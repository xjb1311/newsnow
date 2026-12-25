import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";

export type MemoryCategory = "profile" | "preference" | "habit" | "goal" | "fact";

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  createdAt: string;
  updatedAt: string;
}

const MAX_MEMORIES = 200;

let memoryPath = "";
let cache: MemoryItem[] | null = null;

function ensurePath(): string {
  if (memoryPath) return memoryPath;
  const dir = app?.getPath ? app.getPath("userData") : process.cwd();
  mkdirSync(dir, { recursive: true });
  memoryPath = join(dir, "memory.json");
  return memoryPath;
}

function load(): MemoryItem[] {
  if (cache) return cache;
  const file = ensurePath();
  if (!existsSync(file)) {
    cache = [];
    return cache;
  }
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    cache = Array.isArray(raw) ? (raw as MemoryItem[]) : [];
  } catch (err) {
    console.error("[opendex memory] failed to read memory.json", err);
    cache = [];
  }
  return cache;
}

function persist(items: MemoryItem[]): void {
  const file = ensurePath();
  writeFileSync(file, JSON.stringify(items, null, 2), "utf8");
}

/** Return all saved memories (newest first). */
export function listMemories(): MemoryItem[] {
  return [...load()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Save a new memory or update an identical one. */
export function addMemory(
  content: string,
  category: MemoryCategory = "fact",
): MemoryItem {
  const cleaned = content.trim();
  if (!cleaned) throw new Error("Memory content cannot be empty.");

  const items = load();
  const now = new Date().toISOString();
  const existing = items.find(
    (m) => m.content.toLowerCase() === cleaned.toLowerCase(),
  );
  if (existing) {
    existing.category = category;
    existing.updatedAt = now;
    persist(items);
    return existing;
  }

  const item: MemoryItem = {
    id: randomUUID().slice(0, 8),
    content: cleaned,
    category,
    createdAt: now,
    updatedAt: now,
  };
  items.unshift(item);
  if (items.length > MAX_MEMORIES) {
    items.length = MAX_MEMORIES;
  }
  persist(items);
  return item;
}

/** Delete a memory by exact ID or substring match. Returns removed items. */
export function deleteMemory(idOrQuery: string): MemoryItem[] {
  const q = idOrQuery.trim().toLowerCase();
  if (!q) return [];
  const items = load();
  const byId = items.findIndex((m) => m.id.toLowerCase() === q);
  let removed: MemoryItem[] = [];
  if (byId !== -1) {
    removed = items.splice(byId, 1);
  } else {
    const kept: MemoryItem[] = [];
    for (const item of items) {
      if (item.content.toLowerCase().includes(q)) {
        removed.push(item);
      } else {
        kept.push(item);
      }
    }
    cache = kept;
  }
  if (removed.length > 0) {
    persist(load());
  }
  return removed;
}

/** Wipe all saved memories. */
export function clearMemories(): void {
  cache = [];
  persist([]);
}

export const MEMORY_COMPACT_MIN_ITEMS = 30;
export const MEMORY_COMPACT_MAX_CHARS = 2800;

/** Whether the memory store has grown large enough to warrant automatic compaction. */
export function shouldCompactMemories(): boolean {
  const items = load();
  if (items.length >= MEMORY_COMPACT_MIN_ITEMS) return true;
  const totalChars = items.reduce((sum, m) => sum + m.content.length, 0);
  return totalChars >= MEMORY_COMPACT_MAX_CHARS && items.length > 5;
}

/** Atomically replace all saved memories with a compacted set. */
export function replaceMemories(
  next: Array<{ content: string; category: MemoryCategory }>,
): MemoryItem[] {
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const items: MemoryItem[] = [];
  for (const entry of next) {
    const cleaned = entry.content.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: randomUUID().slice(0, 8),
      content: cleaned,
      category: entry.category,
      createdAt: now,
      updatedAt: now,
    });
    if (items.length >= MAX_MEMORIES) break;
  }
  cache = items;
  persist(items);
  return items;
}

/** Format saved memories for injection into the LLM system prompt. */
export function formatMemoriesForPrompt(): string {
  const items = listMemories();
  if (items.length === 0) return "";
  const lines = items.map((m) => `- [${m.category}] (${m.id}) ${m.content}`);
  return [
    "Personal memory about the user (remembered from past conversations; use naturally and seamlessly without reciting this list):",
    ...lines,
  ].join("\n");
}

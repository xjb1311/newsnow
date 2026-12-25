import { generateText, type LanguageModel } from "ai";
import {
  listMemories,
  replaceMemories,
  shouldCompactMemories,
  type MemoryCategory,
} from "./store";

const VALID_CATEGORIES = new Set<MemoryCategory>([
  "profile",
  "preference",
  "habit",
  "goal",
  "fact",
]);

const MIN_COMPACT_INTERVAL_MS = 60_000;

let compacting = false;
let lastCompactedAt = 0;

function parseCompactedJson(
  raw: string,
): Array<{ content: string; category: MemoryCategory }> | null {
  // Strip optional markdown code fences if the model wrapped the JSON.
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  const start = stripped.indexOf("[");
  const end = stripped.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1)) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    const out: Array<{ content: string; category: MemoryCategory }> = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      const content = typeof rec.content === "string" ? rec.content.trim() : "";
      if (!content) continue;
      const rawCat = typeof rec.category === "string" ? rec.category.trim() : "fact";
      const category: MemoryCategory = VALID_CATEGORIES.has(rawCat as MemoryCategory)
        ? (rawCat as MemoryCategory)
        : "fact";
      out.push({ content, category });
    }
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

/**
 * Automatically compact personal memories in the background when they exceed
 * the item or character threshold. Single-flight + cooldown-protected; failures
 * are swallowed so compaction never disrupts or loses existing memories.
 */
export async function maybeAutoCompactMemories(
  model: LanguageModel,
): Promise<void> {
  if (compacting) return;
  if (Date.now() - lastCompactedAt < MIN_COMPACT_INTERVAL_MS) return;
  if (!shouldCompactMemories()) return;

  const current = listMemories();
  if (current.length <= 5) return;

  compacting = true;
  lastCompactedAt = Date.now();
  try {
    const serialized = current
      .map((m) => `- [${m.category}] ${m.content}`)
      .join("\n");

    const { text } = await generateText({
      model,
      system:
        "You are a personal memory curator. Merge duplicate or overlapping memories, remove outdated/contradicted ones (keep the newer preference), and condense verbose entries into crisp, high-signal standalone facts. Preserve the user's language (Chinese/English). Output ONLY a valid JSON array of objects with `category` (one of: profile, preference, habit, goal, fact) and `content` (string). No markdown fences, no commentary.",
      prompt: `Compact these ${current.length} personal memories into at most 20 concise, non-redundant entries while preserving all important personal details:\n\n${serialized}`,
    });

    const compacted = parseCompactedJson(text);
    if (!compacted) return;

    // Only replace if compaction actually shrank the footprint.
    const oldChars = current.reduce((s, m) => s + m.content.length, 0);
    const newChars = compacted.reduce((s, m) => s + m.content.length, 0);
    if (compacted.length < current.length || newChars < oldChars) {
      replaceMemories(compacted);
      console.log("[opendex memory] auto-compacted", {
        before: current.length,
        after: compacted.length,
      });
    }
  } catch (err) {
    console.error("[opendex memory] auto-compact failed (kept original)", err);
  } finally {
    compacting = false;
  }
}

import { z } from "zod";
import {
  addMemory,
  deleteMemory,
  listMemories,
  type MemoryCategory,
} from "../../main/memory/store";
import type { Skill } from "../types";
import {
  FORGET_FACT_TOOL,
  LIST_MEMORIES_TOOL,
  MEMORY_SKILL_META,
  REMEMBER_FACT_TOOL,
} from "./meta";

const CATEGORY_SCHEMA = z
  .enum(["profile", "preference", "habit", "goal", "fact"])
  .default("fact");

export const memorySkill: Skill = {
  ...MEMORY_SKILL_META,
  systemPrompt: `You have persistent personal memory across conversations, like a thoughtful personal companion (similar to ChatGPT Memory / Dot).
- When the user shares durable personal details — their name, role, preferences, habits, ongoing projects, goals, important people, or things they ask you to remember — proactively call \`${REMEMBER_FACT_TOOL}\` to save a concise, standalone memory.
- Do NOT save transient one-off requests (e.g. "what's the weather right now").
- When the user asks you to forget something or corrects an outdated fact, call \`${FORGET_FACT_TOOL}\` (and save the updated fact if needed).
- Use remembered facts naturally in conversation without awkwardly announcing "according to my memory database".`,
  tools: [
    {
      name: REMEMBER_FACT_TOOL,
      description:
        "Save a durable personal fact, preference, habit, or goal about the user to local persistent memory.",
      inputSchema: z.object({
        content: z
          .string()
          .min(1)
          .describe("Concise, standalone fact to remember about the user."),
        category: CATEGORY_SCHEMA.optional().describe(
          "Category: profile, preference, habit, goal, or fact.",
        ),
      }),
      execute: async ({
        content,
        category,
      }: {
        content: string;
        category?: MemoryCategory;
      }) => {
        const saved = addMemory(content, category ?? "fact");
        return { saved };
      },
    },
    {
      name: FORGET_FACT_TOOL,
      description:
        "Remove a saved personal memory by its ID or a matching keyword when the user asks to forget or update it.",
      inputSchema: z.object({
        idOrQuery: z
          .string()
          .min(1)
          .describe("Memory ID or keyword matching the memory to remove."),
      }),
      execute: async ({ idOrQuery }: { idOrQuery: string }) => {
        const removed = deleteMemory(idOrQuery);
        return { removedCount: removed.length, removed };
      },
    },
    {
      name: LIST_MEMORIES_TOOL,
      description: "List all currently saved personal memories about the user.",
      inputSchema: z.object({}),
      execute: async () => {
        const items = listMemories();
        return { count: items.length, memories: items };
      },
    },
  ],
};

import type { SkillMeta } from "../types";

export const REMEMBER_FACT_TOOL = "rememberFact";
export const FORGET_FACT_TOOL = "forgetFact";
export const LIST_MEMORIES_TOOL = "listMemories";

export const MEMORY_SKILL_META: SkillMeta = {
  id: "memory",
  label: "个人记忆",
  description:
    "跨会话持久记住你的偏好、习惯、背景与目标（类似 ChatGPT / Dot 记忆），全部仅保存在本机。",
  sensitive: false,
};

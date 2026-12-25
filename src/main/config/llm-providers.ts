// Metadata describing the LLM providers OpenDex can route chat through. This
// file is intentionally dependency-free (no electron/node/ai imports) so it can
// be imported as a *value* from both the main process (the model resolver in
// agent/llm/resolve-model.ts) and the renderer (the provider picker UI). The
// resolver maps each provider id to a concrete AI SDK model instance.

import type { LlmProvider, ProviderAuth, SecretName } from "./schema";

export interface ModelOption {
  /** Model id passed to the provider (or the gateway slash-form). */
  id: string;
  label: string;
}

export interface LlmProviderMeta {
  id: LlmProvider;
  label: string;
  /** One-line description shown in the picker. */
  blurb: string;
  /** local = on-device/free · subscription = existing plan via CLI · byok = bring your own key · managed = hosted by us. */
  kind: "local" | "subscription" | "byok" | "managed";
  auth: ProviderAuth;
  /** The secret it needs, when `auth === "key"`. */
  secretName?: SecretName;
  /** Curated model ids. Empty for fixed/local (apple) or unimplemented (opendex).
   *  Direct/gateway/subscription providers also allow a free-text custom id in the UI. */
  models: ModelOption[];
  /** Whether the provider's models can drive tools (skills + computer-use). */
  supportsTools: boolean;
  /** Where to get a key (deep link), shown beside the key field. */
  keyUrl?: string;
  /** Documentation / install link for subscription CLI providers. */
  docsUrl?: string;
  /** Platforms the provider runs on. Omitted = all. */
  platforms?: NodeJS.Platform[];
  /** Reserved but not yet implemented — renders disabled in the picker. */
  comingSoon?: boolean;
  /** Optional caveat surfaced under the provider (e.g. on-device tool limits). */
  note?: string;
}

export const LLM_PROVIDERS: LlmProviderMeta[] = [
  {
    id: "opendex",
    label: "OpenDex",
    blurb: "简单、私密且安全的托管订阅服务。",
    kind: "managed",
    auth: "account",
    supportsTools: true,
    comingSoon: true,
    models: [],
  },
  {
    id: "chatgpt",
    label: "ChatGPT 订阅",
    blurb: "通过本地 Codex CLI 使用 ChatGPT Plus / Pro / Team 订阅，无需 API Key。",
    kind: "subscription",
    auth: "account",
    docsUrl: "https://developers.openai.com/codex/cli/",
    supportsTools: true,
    models: [],
    note: "通过本地 Codex CLI（codex login）登录态运行，选择后将自动读取当前账号可用的真实模型列表。",
  },
  {
    id: "antigravity",
    label: "Antigravity 订阅",
    blurb: "通过本地 Antigravity CLI（agy）使用 Google Antigravity 订阅，无需 API Key。",
    kind: "subscription",
    auth: "account",
    docsUrl: "https://antigravity.google/docs/install/",
    supportsTools: true,
    models: [],
    note: "通过本地 Antigravity CLI（agy）登录态运行，选择后将自动调用 agy models 获取当前账号可用的真实模型列表。",
  },
  {
    id: "apple",
    label: "Apple 智能",
    blurb: "在你的 Mac 本地运行，免费且完全私密。",
    kind: "local",
    auth: "none",
    models: [{ id: "apple-on-device", label: "Apple 端侧模型" }],
    supportsTools: true,
    platforms: ["darwin"],
    note: "完全在你的 Mac 上运行。端侧模型体积较小，如需复杂桌面控制建议使用云端模型。",
  },
  {
    id: "openai",
    label: "OpenAI",
    blurb: "使用你自己的 OpenAI API Key。",
    kind: "byok",
    auth: "key",
    secretName: "OPENAI_API_KEY",
    keyUrl: "https://platform.openai.com/api-keys",
    supportsTools: true,
    models: [
      { id: "gpt-5", label: "GPT-5" },
      { id: "gpt-5-mini", label: "GPT-5 mini" },
      { id: "gpt-4.1", label: "GPT-4.1" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    blurb: "使用你自己的 Anthropic API Key。",
    kind: "byok",
    auth: "key",
    secretName: "ANTHROPIC_API_KEY",
    keyUrl: "https://console.anthropic.com/settings/keys",
    supportsTools: true,
    models: [
      { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
      { id: "claude-opus-4-8", label: "Claude Opus 4.8" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
    ],
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    blurb: "使用你自己的 xAI API Key。",
    kind: "byok",
    auth: "key",
    secretName: "XAI_API_KEY",
    keyUrl: "https://console.x.ai/team/default/api-keys",
    supportsTools: true,
    models: [
      { id: "grok-4.20-reasoning", label: "Grok 4.20（推理）" },
      { id: "grok-4.20-non-reasoning", label: "Grok 4.20（快速）" },
      { id: "grok-4.3", label: "Grok 4.3" },
      { id: "grok-3-mini", label: "Grok 3 mini" },
    ],
  },
  {
    id: "gateway",
    label: "Vercel AI Gateway",
    blurb: "高级选项 — 一个密钥调用任意厂商模型，使用 provider/model 格式。",
    kind: "byok",
    auth: "key",
    secretName: "AI_GATEWAY_API_KEY",
    keyUrl: "https://vercel.com/d?to=%2F%5Bteam%5D%2F~%2Fai%2Fapi-keys&title=AI+Gateway+API+Key",
    supportsTools: true,
    models: [
      { id: "anthropic/claude-sonnet-4-6", label: "anthropic/claude-sonnet-4-6" },
      { id: "openai/gpt-5", label: "openai/gpt-5" },
      { id: "xai/grok-4.20-reasoning", label: "xai/grok-4.20-reasoning" },
      { id: "google/gemini-2.5-pro", label: "google/gemini-2.5-pro" },
    ],
  },
];

export function getProviderMeta(id: LlmProvider): LlmProviderMeta | undefined {
  return LLM_PROVIDERS.find((p) => p.id === id);
}

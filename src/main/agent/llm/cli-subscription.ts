import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { LanguageModel } from "ai";
import type { ModelOption } from "../../config/llm-providers";

export type SubscriptionProvider = "chatgpt" | "antigravity";

export interface SubscriptionAvailability {
  available: boolean;
  installed: boolean;
  authenticated?: boolean;
  binaryPath?: string;
  reason?: string;
}

export interface SubscriptionModelsResult {
  models: ModelOption[];
  error?: string;
}

type LanguageModelV3 = Extract<LanguageModel, { specificationVersion: "v3" }>;
type CallOptions = Parameters<LanguageModelV3["doStream"]>[0];
type StreamResult = Awaited<ReturnType<LanguageModelV3["doStream"]>>;
type StreamPart = StreamResult["stream"] extends ReadableStream<infer T> ? T : never;
type GenerateResult = Awaited<ReturnType<LanguageModelV3["doGenerate"]>>;
type Usage = GenerateResult["usage"];
type FinishReason = GenerateResult["finishReason"];

const TOOL_CALL_OPEN = "<opendex_tool_call>";
const TOOL_CALL_CLOSE = "</opendex_tool_call>";

function emptyUsage(inputTotal?: number, outputTotal?: number): Usage {
  return {
    inputTokens: {
      total: inputTotal,
      noCache: inputTotal,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: {
      total: outputTotal,
      text: outputTotal,
      reasoning: undefined,
    },
  };
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(
      filePath,
      process.platform === "win32" ? constants.F_OK : constants.X_OK,
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Locate a CLI binary on PATH plus common macOS/Linux/Windows install dirs.
 * GUI Electron apps on macOS often inherit a minimal PATH without Homebrew or
 * ~/.local/bin, so we check those explicitly too.
 */
export function findCliBinary(name: string): string | null {
  const home = homedir();
  const pathEntries = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const extraDirs =
    process.platform === "win32"
      ? [
          join(home, "AppData", "Roaming", "npm"),
          join(home, "AppData", "Local", "Programs", "antigravity-cli"),
          join(home, ".local", "bin"),
        ]
      : [
          join(home, ".local", "bin"),
          "/opt/homebrew/bin",
          "/usr/local/bin",
          join(home, ".npm-global", "bin"),
          join(home, ".volta", "bin"),
          join(home, ".nvm", "current", "bin"),
        ];

  const candidates =
    process.platform === "win32"
      ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`, name]
      : [name];

  const seen = new Set<string>();
  for (const dir of [...pathEntries, ...extraDirs]) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    for (const file of candidates) {
      const full = join(dir, file);
      if (isExecutable(full)) return full;
    }
  }
  return null;
}

/** Probe whether a subscription CLI (`codex` or `agy`) is installed and ready. */
export async function checkSubscriptionAvailability(
  provider: SubscriptionProvider,
): Promise<SubscriptionAvailability> {
  if (provider === "chatgpt") {
    const binaryPath = findCliBinary("codex");
    if (!binaryPath) {
      return {
        available: false,
        installed: false,
        reason:
          "未找到 Codex CLI（codex）。请先安装并在终端运行 `codex login` 登录 ChatGPT 订阅账号。",
      };
    }
    const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");
    const hasAuthFile = existsSync(join(codexHome, "auth.json"));
    return {
      available: true,
      installed: true,
      authenticated: hasAuthFile ? true : undefined,
      binaryPath,
      reason: hasAuthFile
        ? undefined
        : "已检测到 Codex CLI。如尚未登录，请在终端运行 `codex login` 完成登录。",
    };
  }

  const binaryPath = findCliBinary("agy");
  if (!binaryPath) {
    return {
      available: false,
      installed: false,
      reason:
        "未找到 Antigravity CLI（agy）。请先安装并登录你的 Google 账号以使用 Antigravity 订阅。",
    };
  }
  return {
    available: true,
    installed: true,
    binaryPath,
  };
}

function runCliCapture(
  binaryPath: string,
  args: string[],
  timeoutMs = 8000,
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      binaryPath,
      args,
      { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, env: process.env },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: typeof stdout === "string" ? stdout : "",
          stderr: typeof stderr === "string" ? stderr : "",
        });
      },
    );
  });
}

function dedupeModels(items: ModelOption[]): ModelOption[] {
  const seen = new Set<string>();
  const out: ModelOption[] = [];
  for (const item of items) {
    const id = item.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: item.label.trim() || id });
  }
  return out;
}

function parseModelsFromJson(raw: string): ModelOption[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object"
        ? ((parsed as Record<string, unknown>).models ??
          (parsed as Record<string, unknown>).data ??
          (parsed as Record<string, unknown>).items)
        : null;
    if (!Array.isArray(list)) return [];

    const out: ModelOption[] = [];
    for (const entry of list) {
      if (typeof entry === "string" && entry.trim()) {
        out.push({ id: entry.trim(), label: entry.trim() });
        continue;
      }
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      if (rec.visibility === "hide" || rec.hidden === true) continue;
      const id = readString(rec, "slug", "id", "model", "name");
      if (!id) continue;
      const displayName = readString(rec, "display_name", "displayName", "label", "title", "name");
      const label =
        displayName && displayName !== id ? `${displayName} (${id})` : id;
      out.push({ id, label });
    }
    return dedupeModels(out);
  } catch {
    return [];
  }
}

function parseModelsFromText(raw: string): ModelOption[] {
  const noAnsi = raw.replace(/\u001b\[[0-9;]*m/g, "");
  const out: ModelOption[] = [];
  for (const rawLine of noAnsi.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip table headers / decorative separators / prompts.
    if (
      /^[-=─│┌┐└┘]+$/.test(line) ||
      /^(MODEL|SLUG|ID|AVAILABLE|NAME)\b/i.test(line)
    ) {
      continue;
    }
    // Match lines like: "gemini-3.8-flash-high   Gemini 3.8 Flash (High)"
    // or bullet/prefix lines like "* gemini-3.8-flash-high - Gemini 3.8 Flash"
    const cleaned = line.replace(/^[*•\-]\s+/, "");
    const match = cleaned.match(/^([a-zA-Z0-9][a-zA-Z0-9._:/-]*)(?:\s{2,}|\t|\s+[-–—]\s+|\s+)(.*)$/);
    if (match) {
      const id = match[1];
      const rest = match[2]?.trim();
      if (!id || id.length < 3 || !/[a-zA-Z]/.test(id)) continue;
      const label = rest && rest !== id ? `${rest} (${id})` : id;
      out.push({ id, label });
    } else if (/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,}$/.test(cleaned)) {
      out.push({ id: cleaned, label: cleaned });
    }
  }
  return dedupeModels(out);
}

/**
 * Dynamically fetch the real models available to the user's local subscription
 * account (never returns hardcoded presets).
 */
export async function listSubscriptionModels(
  provider: SubscriptionProvider,
): Promise<SubscriptionModelsResult> {
  if (provider === "antigravity") {
    const binaryPath = findCliBinary("agy");
    if (!binaryPath) {
      return { models: [], error: "未检测到 Antigravity CLI（agy）。" };
    }

    // Try JSON output first, then fall back to plain `agy models`.
    const jsonRun = await runCliCapture(binaryPath, ["models", "--json"]);
    if (jsonRun.ok && jsonRun.stdout.trim()) {
      const models = parseModelsFromJson(jsonRun.stdout);
      if (models.length > 0) return { models };
    }

    const textRun = await runCliCapture(binaryPath, ["models"]);
    if (textRun.stdout.trim()) {
      const fromJson = parseModelsFromJson(textRun.stdout);
      if (fromJson.length > 0) return { models: fromJson };
      const fromText = parseModelsFromText(textRun.stdout);
      if (fromText.length > 0) return { models: fromText };
    }

    const errLine = textRun.stderr.trim().split("\n")[0];
    return {
      models: [],
      error: errLine || "未能从 `agy models` 获取到可用模型，请确认已完成登录。",
    };
  }

  // ChatGPT subscription via Codex CLI.
  const binaryPath = findCliBinary("codex");
  if (!binaryPath) {
    return { models: [], error: "未检测到 Codex CLI（codex）。" };
  }

  const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");
  const cachePath = join(codexHome, "models_cache.json");
  if (existsSync(cachePath)) {
    try {
      const models = parseModelsFromJson(readFileSync(cachePath, "utf8"));
      if (models.length > 0) return { models };
    } catch {
      // Fall through to CLI probes.
    }
  }

  // Try `codex models list --json` / `codex models list` on newer Codex CLIs.
  for (const args of [["models", "list", "--json"], ["models", "list"]]) {
    const res = await runCliCapture(binaryPath, args);
    if (res.ok && res.stdout.trim()) {
      const fromJson = parseModelsFromJson(res.stdout);
      if (fromJson.length > 0) return { models: fromJson };
      const fromText = parseModelsFromText(res.stdout);
      if (fromText.length > 0) return { models: fromText };
    }
  }

  // Fallback: read the user's configured default model from ~/.codex/config.toml.
  const configTomlPath = join(codexHome, "config.toml");
  if (existsSync(configTomlPath)) {
    try {
      const content = readFileSync(configTomlPath, "utf8");
      const m = content.match(/^\s*model\s*=\s*["']([^"']+)["']/m);
      if (m?.[1]) {
        return { models: [{ id: m[1], label: m[1] }] };
      }
    } catch {
      // ignore
    }
  }

  return {
    models: [],
    error: "未读取到 Codex 模型缓存，请先运行一次 `codex` 完成登录或手动输入模型 ID。",
  };
}

/** Convert AI SDK v3 prompt messages + optional OpenDex tool specs into a single prompt. */
function serializePrompt(options: CallOptions): { prompt: string; hasTools: boolean } {
  const sections: string[] = [];
  const systemParts: string[] = [];
  const transcript: string[] = [];

  for (const msg of options.prompt) {
    if (msg.role === "system") {
      systemParts.push(msg.content);
      continue;
    }

    if (msg.role === "user") {
      const text = msg.content
        .map((part) => {
          if (part.type === "text") return part.text;
          if (part.type === "file") {
            return `[attached ${part.mediaType || "file"}${part.filename ? `: ${part.filename}` : ""}]`;
          }
          return "";
        })
        .filter(Boolean)
        .join("\n");
      if (text) transcript.push(`User: ${text}`);
      continue;
    }

    if (msg.role === "assistant") {
      const parts: string[] = [];
      for (const part of msg.content) {
        if (part.type === "text" && part.text) {
          parts.push(part.text);
        } else if (part.type === "tool-call") {
          parts.push(
            `${TOOL_CALL_OPEN}${JSON.stringify({
              name: part.toolName,
              input: part.input,
            })}${TOOL_CALL_CLOSE}`,
          );
        }
      }
      if (parts.length > 0) transcript.push(`Assistant: ${parts.join("\n")}`);
      continue;
    }

    if (msg.role === "tool") {
      for (const part of msg.content) {
        if (part.type === "tool-result") {
          transcript.push(
            `Tool result (${part.toolName}): ${JSON.stringify(part.output)}`,
          );
        }
      }
    }
  }

  if (systemParts.length > 0) {
    sections.push(`System instructions:\n${systemParts.join("\n\n")}`);
  }

  const functionTools = (options.tools ?? []).filter(
    (t): t is Extract<NonNullable<CallOptions["tools"]>[number], { type: "function" }> =>
      t.type === "function",
  );

  if (functionTools.length > 0) {
    const toolDefs = functionTools.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    }));
    sections.push(
      [
        "OpenDex host tools available to you:",
        JSON.stringify(toolDefs),
        `If you need to call one of these OpenDex host tools, respond ONLY with one or more blocks in this exact format and no other text:`,
        `${TOOL_CALL_OPEN}{"name":"<tool_name>","input":{...}}${TOOL_CALL_CLOSE}`,
        "Otherwise, answer the user directly in plain text following the system instructions above.",
      ].join("\n"),
    );
  }

  if (transcript.length > 0) {
    sections.push(`Conversation:\n${transcript.join("\n\n")}`);
  }

  sections.push("Respond as Assistant:");

  return {
    prompt: sections.join("\n\n"),
    hasTools: functionTools.length > 0,
  };
}

interface ParsedToolCall {
  toolCallId: string;
  toolName: string;
  input: string;
}

/** Extract any `<opendex_tool_call>...</opendex_tool_call>` blocks from model text. */
function extractToolCalls(fullText: string): {
  cleanedText: string;
  toolCalls: ParsedToolCall[];
} {
  const toolCalls: ParsedToolCall[] = [];
  const regex = new RegExp(
    `${TOOL_CALL_OPEN}\\s*([\\s\\S]*?)\\s*${TOOL_CALL_CLOSE}`,
    "g",
  );
  let match: RegExpExecArray | null;
  while ((match = regex.exec(fullText)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson) as {
        name?: unknown;
        input?: unknown;
        arguments?: unknown;
      };
      if (typeof parsed.name === "string" && parsed.name) {
        const args = parsed.input ?? parsed.arguments ?? {};
        toolCalls.push({
          toolCallId: `cli_${randomUUID().slice(0, 12)}`,
          toolName: parsed.name,
          input: typeof args === "string" ? args : JSON.stringify(args),
        });
      }
    } catch {
      // Malformed tool-call JSON — ignore and leave text handling to fallback.
    }
  }
  const cleanedText = fullText.replace(regex, "").trim();
  return { cleanedText, toolCalls };
}

/** Safely read a string field from an unknown JSON record. */
function readString(obj: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.length > 0) return val;
  }
  return undefined;
}

function readNumber(obj: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  return undefined;
}

/** Extract assistant text from a Codex `--json` event line. */
function parseCodexEvent(
  event: Record<string, unknown>,
  emittedSoFar: string,
): {
  delta?: string;
  error?: string;
  usage?: Usage;
} {
  const type = typeof event.type === "string" ? event.type : "";

  if (type === "error" || type === "turn.failed") {
    const errObj = event.error as Record<string, unknown> | string | undefined;
    const message =
      typeof errObj === "string"
        ? errObj
        : errObj && typeof errObj === "object"
          ? readString(errObj, "message", "error")
          : readString(event, "message");
    return { error: message || "Codex CLI returned an error" };
  }

  if (type === "turn.completed") {
    const u = event.usage as Record<string, unknown> | undefined;
    if (u && typeof u === "object") {
      return {
        usage: emptyUsage(
          readNumber(u, "input_tokens", "inputTokens"),
          readNumber(u, "output_tokens", "outputTokens"),
        ),
      };
    }
    return {};
  }

  // Incremental text delta events (if emitted by newer Codex CLI versions).
  if (type === "response.output_text.delta" || type === "item.delta") {
    const delta = readString(event, "delta", "text");
    if (delta) return { delta };
  }

  // Completed or updated item containing agent_message / assistant_message.
  if (type === "item.completed" || type === "item.updated") {
    const item = event.item as Record<string, unknown> | undefined;
    if (!item || typeof item !== "object") return {};
    const itemType = readString(item, "type", "item_type");
    if (itemType === "agent_message" || itemType === "assistant_message") {
      let text = readString(item, "text");
      if (!text && Array.isArray(item.content)) {
        text = item.content
          .map((c) =>
            c && typeof c === "object"
              ? readString(c as Record<string, unknown>, "text", "value") ?? ""
              : "",
          )
          .join("");
      }
      if (text) {
        if (text.startsWith(emittedSoFar)) {
          const suffix = text.slice(emittedSoFar.length);
          return suffix ? { delta: suffix } : {};
        }
        if (emittedSoFar.length === 0) return { delta: text };
        return { delta: `\n${text}` };
      }
    }
  }

  return {};
}

/** Extract assistant text from an Antigravity `agy --output-format stream-json` NDJSON line. */
function parseAntigravityEvent(
  event: Record<string, unknown>,
  emittedSoFar: string,
): {
  delta?: string;
  error?: string;
  usage?: Usage;
} {
  const type = typeof event.type === "string" ? event.type : "";

  if (type === "error" || event.status === "error") {
    const errObj = event.error as Record<string, unknown> | string | undefined;
    const message =
      typeof errObj === "string"
        ? errObj
        : errObj && typeof errObj === "object"
          ? readString(errObj, "message", "error")
          : readString(event, "message", "error");
    return { error: message || "Antigravity CLI returned an error" };
  }

  if (type === "step_update") {
    const stepType = readString(event, "step_type", "stepType");
    // Only surface assistant text / response steps (skip internal tool/thought logs).
    if (
      stepType &&
      !["text", "response", "assistant", "message", "output", "final_response"].some((k) =>
        stepType.toLowerCase().includes(k),
      )
    ) {
      return {};
    }
    const delta = readString(event, "delta");
    if (delta) return { delta };

    const step = event.step as Record<string, unknown> | undefined;
    const text =
      readString(event, "text", "content", "response") ??
      (step && typeof step === "object"
        ? readString(step, "text", "content", "response")
        : undefined);
    if (text) {
      if (text.startsWith(emittedSoFar)) {
        const suffix = text.slice(emittedSoFar.length);
        return suffix ? { delta: suffix } : {};
      }
      if (!emittedSoFar.includes(text)) {
        return { delta: text };
      }
    }
    return {};
  }

  if (type === "result" || "response" in event) {
    const u = event.usage as Record<string, unknown> | undefined;
    const usage =
      u && typeof u === "object"
        ? emptyUsage(
            readNumber(u, "input_tokens", "inputTokens", "input"),
            readNumber(u, "output_tokens", "outputTokens", "output"),
          )
        : undefined;

    const responseText = readString(event, "response", "text", "output");
    if (responseText) {
      if (responseText.startsWith(emittedSoFar)) {
        const suffix = responseText.slice(emittedSoFar.length);
        return { delta: suffix || undefined, usage };
      }
      if (emittedSoFar.length === 0) {
        return { delta: responseText, usage };
      }
    }
    return { usage };
  }

  return {};
}

function buildSpawnSpec(
  provider: SubscriptionProvider,
  binaryPath: string,
  modelId: string,
  prompt: string,
): { args: string[]; stdinText?: string } {
  const explicitModel = modelId && modelId !== "default" ? modelId : undefined;

  if (provider === "chatgpt") {
    const args = ["exec", "--json", "--skip-git-repo-check", "--sandbox", "read-only"];
    if (explicitModel) args.push("--model", explicitModel);
    // `-` reads the prompt from stdin so long conversations never hit argv limits.
    args.push("-");
    return { args, stdinText: prompt };
  }

  // Antigravity CLI (`agy`): `-p` takes the prompt value and must come last.
  const args = ["--output-format", "stream-json"];
  if (explicitModel) args.push("--model", explicitModel);
  args.push("-p", prompt);
  return { args };
}

function killProcess(child: ChildProcess) {
  if (child.killed) return;
  try {
    child.kill("SIGTERM");
    setTimeout(() => {
      if (!child.killed) {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
    }, 1500);
  } catch {
    // ignore
  }
}

/**
 * Create an AI SDK v3 `LanguageModel` backed by the official Codex CLI
 * (`chatgpt` subscription) or official Antigravity CLI (`antigravity` subscription).
 */
export function createCliSubscriptionModel(
  provider: SubscriptionProvider,
  modelId: string,
): LanguageModelV3 {
  const effectiveModelId = modelId || "default";

  const runStream = async (options: CallOptions): Promise<StreamResult> => {
    const binaryName = provider === "chatgpt" ? "codex" : "agy";
    const binaryPath = findCliBinary(binaryName);
    if (!binaryPath) {
      throw new Error(
        provider === "chatgpt"
          ? "Codex CLI (codex) is not installed — install it and run `codex login` to use your ChatGPT subscription"
          : "Antigravity CLI (agy) is not installed — install it and sign in to use your Antigravity subscription",
      );
    }

    const { prompt, hasTools } = serializePrompt(options);
    const { args, stdinText } = buildSpawnSpec(
      provider,
      binaryPath,
      effectiveModelId,
      prompt,
    );

    const stream = new ReadableStream<StreamPart>({
      start(controller) {
        controller.enqueue({ type: "stream-start", warnings: [] });

        const child = spawn(binaryPath, args, {
          stdio: ["pipe", "pipe", "pipe"],
          env: process.env,
        });

        const textId = `txt_${randomUUID().slice(0, 8)}`;
        let textStarted = false;
        let emittedText = "";
        let bufferedForTools = "";
        let lineBuffer = "";
        let stderrText = "";
        let parsedError: string | null = null;
        let finalUsage: Usage = emptyUsage();
        let closed = false;

        const onAbort = () => {
          killProcess(child);
        };
        if (options.abortSignal) {
          if (options.abortSignal.aborted) {
            killProcess(child);
          } else {
            options.abortSignal.addEventListener("abort", onAbort, { once: true });
          }
        }

        const emitTextDelta = (delta: string) => {
          if (!delta) return;
          emittedText += delta;
          if (hasTools) {
            // Buffer when OpenDex host tools are enabled so we can cleanly
            // detect and parse `<opendex_tool_call>` blocks without speaking them.
            bufferedForTools += delta;
            return;
          }
          if (!textStarted) {
            textStarted = true;
            controller.enqueue({ type: "text-start", id: textId });
          }
          controller.enqueue({ type: "text-delta", id: textId, delta });
        };

        const handleLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line) return;
          if (!line.startsWith("{")) {
            // Plain-text fallback if a CLI version outputs non-JSON text.
            emitTextDelta(emittedText ? `\n${line}` : line);
            return;
          }
          try {
            const event = JSON.parse(line) as Record<string, unknown>;
            const parsed =
              provider === "chatgpt"
                ? parseCodexEvent(event, emittedText)
                : parseAntigravityEvent(event, emittedText);
            if (parsed.error) parsedError = parsed.error;
            if (parsed.usage) finalUsage = parsed.usage;
            if (parsed.delta) emitTextDelta(parsed.delta);
          } catch {
            // Ignore partial/non-JSON diagnostic lines.
          }
        };

        child.stdout?.setEncoding("utf8");
        child.stdout?.on("data", (chunk: string) => {
          lineBuffer += chunk;
          let idx = lineBuffer.indexOf("\n");
          while (idx !== -1) {
            handleLine(lineBuffer.slice(0, idx));
            lineBuffer = lineBuffer.slice(idx + 1);
            idx = lineBuffer.indexOf("\n");
          }
        });

        child.stderr?.setEncoding("utf8");
        child.stderr?.on("data", (chunk: string) => {
          stderrText += chunk;
        });

        child.on("error", (err) => {
          if (closed) return;
          closed = true;
          options.abortSignal?.removeEventListener("abort", onAbort);
          controller.enqueue({ type: "error", error: err });
          controller.close();
        });

        child.on("close", (code) => {
          if (closed) return;
          closed = true;
          options.abortSignal?.removeEventListener("abort", onAbort);

          if (lineBuffer.trim()) handleLine(lineBuffer);

          if (options.abortSignal?.aborted) {
            controller.close();
            return;
          }

          if (parsedError || (code !== 0 && emittedText.length === 0)) {
            const detail =
              parsedError ||
              stderrText.trim().split("\n").find((l) => l.trim().length > 0) ||
              `${binaryName} exited with code ${code}`;
            controller.enqueue({ type: "error", error: new Error(detail) });
            controller.close();
            return;
          }

          let finishReason: FinishReason = { unified: "stop", raw: "stop" };

          if (hasTools) {
            const { cleanedText, toolCalls } = extractToolCalls(bufferedForTools);
            if (cleanedText) {
              controller.enqueue({ type: "text-start", id: textId });
              controller.enqueue({
                type: "text-delta",
                id: textId,
                delta: cleanedText,
              });
              controller.enqueue({ type: "text-end", id: textId });
            }
            if (toolCalls.length > 0) {
              for (const tc of toolCalls) {
                controller.enqueue({
                  type: "tool-call",
                  toolCallId: tc.toolCallId,
                  toolName: tc.toolName,
                  input: tc.input,
                });
              }
              finishReason = { unified: "tool-calls", raw: "tool_calls" };
            }
          } else if (textStarted) {
            controller.enqueue({ type: "text-end", id: textId });
          }

          controller.enqueue({
            type: "finish",
            usage: finalUsage,
            finishReason,
          });
          controller.close();
        });

        if (stdinText !== undefined) {
          child.stdin?.write(stdinText);
        }
        child.stdin?.end();
      },
    });

    return { stream };
  };

  return {
    specificationVersion: "v3",
    provider: `${provider}-subscription`,
    modelId: effectiveModelId,
    supportedUrls: {},
    doStream: runStream,
    async doGenerate(options: CallOptions): Promise<GenerateResult> {
      const { stream } = await runStream(options);
      const reader = stream.getReader();
      let text = "";
      const content: GenerateResult["content"] = [];
      let usage: Usage = emptyUsage();
      let finishReason: FinishReason = { unified: "stop", raw: "stop" };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.type === "text-delta") {
          text += value.delta;
        } else if (value.type === "tool-call") {
          content.push(value);
        } else if (value.type === "finish") {
          usage = value.usage;
          finishReason = value.finishReason;
        } else if (value.type === "error") {
          throw value.error instanceof Error
            ? value.error
            : new Error(String(value.error));
        }
      }

      if (text) {
        content.unshift({ type: "text", text });
      }

      return {
        content,
        finishReason,
        usage,
        warnings: [],
      };
    },
  };
}

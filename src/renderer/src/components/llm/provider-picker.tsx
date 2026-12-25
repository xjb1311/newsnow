import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Cloud,
  Cpu,
  KeyRound,
  Network,
  RefreshCw,
  Sparkles,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import type {
  DeepPartial,
  LlmProvider,
  OpenDexConfig,
  PublicConfig,
  SecretName,
} from "../../../../main/config/schema";
import type {
  SubscriptionAvailability,
  SubscriptionProvider,
} from "../../../../main/agent/llm/cli-subscription";
import {
  LLM_PROVIDERS,
  getProviderMeta,
  type LlmProviderMeta,
  type ModelOption,
} from "../../../../main/config/llm-providers";
import { SecretField, SelectField, TextField } from "../ui/fields";

/** Per-provider glyph — conveys the kind at a glance (on-device / subscription / key / cloud). */
const PROVIDER_ICON: Record<LlmProvider, LucideIcon> = {
  apple: Cpu,
  chatgpt: Sparkles,
  antigravity: Terminal,
  openai: KeyRound,
  anthropic: KeyRound,
  xai: KeyRound,
  gateway: Network,
  opendex: Cloud,
};

const CUSTOM = "__custom__";

/** First curated model for a provider, or "" when models are loaded dynamically. */
export function defaultModelFor(id: LlmProvider): string {
  return getProviderMeta(id)?.models[0]?.id ?? "";
}

interface AppleState {
  loading: boolean;
  available: boolean;
  reason?: string;
}

export interface SubscriptionState extends SubscriptionAvailability {
  loading: boolean;
}

export interface SubscriptionStates {
  chatgpt: SubscriptionState;
  antigravity: SubscriptionState;
  refresh: () => void;
}

function isSubscriptionProvider(id: LlmProvider): id is SubscriptionProvider {
  return id === "chatgpt" || id === "antigravity";
}

/** Whether the configured provider has everything it needs to actually run —
 *  used to gate the onboarding "Continue" button. */
export function isProviderReady(
  data: PublicConfig,
  provider: LlmProvider | null,
  apple: { available: boolean },
  subscriptions?: Pick<SubscriptionStates, "chatgpt" | "antigravity">,
): boolean {
  if (!provider) return false;
  const meta = getProviderMeta(provider);
  if (!meta || meta.comingSoon) return false;
  if (meta.auth === "none") return provider === "apple" ? apple.available : true;
  if (isSubscriptionProvider(provider)) {
    return subscriptions ? subscriptions[provider].available : true;
  }
  if (meta.auth === "account") return false;
  // key auth: needs the secret present and a model chosen.
  return Boolean(meta.secretName && data.secrets[meta.secretName] && data.config.llm.model);
}

export function useAppleAvailability(): AppleState {
  const [state, setState] = useState<AppleState>({ loading: true, available: false });
  useEffect(() => {
    if (window.opendex.platform !== "darwin") {
      setState({ loading: false, available: false, reason: "需要搭载 Apple Silicon 的 macOS" });
      return;
    }
    let active = true;
    window.opendex
      .appleAvailability()
      .then((r) => active && setState({ loading: false, ...r }))
      .catch(
        () =>
          active &&
          setState({ loading: false, available: false, reason: "Apple 智能当前不可用" }),
      );
    return () => {
      active = false;
    };
  }, []);
  return state;
}

export function useSubscriptionAvailability(): SubscriptionStates {
  const [chatgpt, setChatgpt] = useState<SubscriptionState>({
    loading: true,
    available: false,
    installed: false,
  });
  const [antigravity, setAntigravity] = useState<SubscriptionState>({
    loading: true,
    available: false,
    installed: false,
  });

  const probe = useCallback(() => {
    let active = true;
    setChatgpt((prev) => ({ ...prev, loading: true }));
    setAntigravity((prev) => ({ ...prev, loading: true }));

    window.opendex
      .subscriptionAvailability("chatgpt")
      .then((r) => active && setChatgpt({ loading: false, ...r }))
      .catch(
        () =>
          active &&
          setChatgpt({
            loading: false,
            available: false,
            installed: false,
            reason: "无法检测 Codex CLI 状态。",
          }),
      );

    window.opendex
      .subscriptionAvailability("antigravity")
      .then((r) => active && setAntigravity({ loading: false, ...r }))
      .catch(
        () =>
          active &&
          setAntigravity({
            loading: false,
            available: false,
            installed: false,
            reason: "无法检测 Antigravity CLI 状态。",
          }),
      );

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => probe(), [probe]);

  return { chatgpt, antigravity, refresh: probe };
}

/**
 * The language-model provider chooser, shared by onboarding and Settings.
 */
export function ProviderPicker({
  data,
  selected,
  onSelect,
  setConfig,
  setSecret,
  apple,
  subscriptions,
}: {
  data: PublicConfig;
  selected: LlmProvider | null;
  onSelect: (id: LlmProvider) => void;
  setConfig: (patch: DeepPartial<OpenDexConfig>) => void;
  setSecret: (name: SecretName, value: string) => void;
  apple: AppleState;
  subscriptions?: SubscriptionStates;
}) {
  const isMac = window.opendex.platform === "darwin";
  // Hide Apple entirely off-Mac; show it disabled-with-reason on Macs.
  const providers = LLM_PROVIDERS.filter((p) => !(p.id === "apple" && !isMac));
  const meta = selected ? getProviderMeta(selected) : undefined;

  const configRef = useRef<HTMLDivElement>(null);
  const prevSelected = useRef(selected);
  useEffect(() => {
    if (prevSelected.current === selected) return;
    prevSelected.current = selected;
    if (!selected || getProviderMeta(selected)?.comingSoon) return;
    const id = requestAnimationFrame(() =>
      configRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
    return () => cancelAnimationFrame(id);
  }, [selected]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2">
        {providers.map((p) => (
          <ProviderCard
            key={p.id}
            meta={p}
            selected={selected === p.id}
            apple={apple}
            subscriptions={subscriptions}
            onSelect={() => onSelect(p.id)}
          />
        ))}
      </div>
      {meta && !meta.comingSoon && (
        <div ref={configRef} className="scroll-mb-24">
          <ProviderConfig
            data={data}
            meta={meta}
            setConfig={setConfig}
            setSecret={setSecret}
            apple={apple}
            subscriptions={subscriptions}
          />
        </div>
      )}
    </div>
  );
}

function ProviderCard({
  meta,
  selected,
  apple,
  subscriptions,
  onSelect,
}: {
  meta: LlmProviderMeta;
  selected: boolean;
  apple: AppleState;
  subscriptions?: SubscriptionStates;
  onSelect: () => void;
}) {
  const Icon = PROVIDER_ICON[meta.id];
  const appleUnavailable = meta.id === "apple" && !apple.loading && !apple.available;
  const disabled = meta.comingSoon || appleUnavailable;

  const subState =
    subscriptions && isSubscriptionProvider(meta.id) ? subscriptions[meta.id] : undefined;

  const chip = meta.comingSoon
    ? "即将推出"
    : meta.id === "apple"
      ? apple.loading
        ? "检测中…"
        : apple.available
          ? "免费"
          : "不可用"
      : isSubscriptionProvider(meta.id)
        ? subState?.loading
          ? "检测中…"
          : subState?.available
            ? "订阅"
            : "需要配置"
        : meta.id === "gateway"
          ? "高级"
          : undefined;

  const body = appleUnavailable && apple.reason ? apple.reason : meta.blurb;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onSelect}
      className={`group flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition ${selected
          ? "border-ring bg-secondary ring-1 ring-ring/40"
          : disabled
            ? "border-input bg-card/40"
            : "border-input bg-card/40 hover:border-ring/60 hover:bg-card/70"
        } ${disabled ? "cursor-not-allowed opacity-55" : ""}`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg border transition ${selected
            ? "border-ring/50 bg-background text-foreground"
            : disabled
              ? "border-border bg-background/60 text-muted-foreground"
              : "border-border bg-background/60 text-muted-foreground group-hover:text-foreground/80"
          }`}
      >
        <Icon className="size-4" />
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground/90">{meta.label}</span>
          {chip && (
            <span className="shrink-0 rounded-full border border-border bg-background/60 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground">
              {chip}
            </span>
          )}
        </span>
        <span className="text-xs leading-snug text-muted-foreground">{body}</span>
      </span>

      {selected && (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

function ProviderConfig({
  data,
  meta,
  setConfig,
  setSecret,
  apple,
  subscriptions,
}: {
  data: PublicConfig;
  meta: LlmProviderMeta;
  setConfig: (patch: DeepPartial<OpenDexConfig>) => void;
  setSecret: (name: SecretName, value: string) => void;
  apple: AppleState;
  subscriptions?: SubscriptionStates;
}) {
  const model = data.config.llm.model;
  const subProvider: SubscriptionProvider | null = isSubscriptionProvider(meta.id)
    ? meta.id
    : null;
  const isSub = subProvider !== null;
  const subState = subscriptions && subProvider ? subscriptions[subProvider] : undefined;

  const [dynamicModels, setDynamicModels] = useState<ModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | undefined>(undefined);

  const fetchSubscriptionModels = useCallback(
    (providerId: SubscriptionProvider) => {
      let active = true;
      setModelsLoading(true);
      setModelsError(undefined);
      window.opendex
        .subscriptionModels(providerId)
        .then((res) => {
          if (!active) return;
          setDynamicModels(res.models);
          setModelsError(res.error);
          setModelsLoading(false);
          // If the user hasn't picked a model yet (or still has "default"), auto-select the first real model.
          if (res.models.length > 0 && (!data.config.llm.model || data.config.llm.model === "default")) {
            setConfig({ llm: { provider: providerId, model: res.models[0].id } });
          }
        })
        .catch(() => {
          if (!active) return;
          setDynamicModels([]);
          setModelsError("获取真实模型列表失败，请确认 CLI 已登录。");
          setModelsLoading(false);
        });
      return () => {
        active = false;
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setConfig],
  );

  useEffect(() => {
    if (!subProvider) {
      setDynamicModels([]);
      setModelsLoading(false);
      setModelsError(undefined);
      return;
    }
    return fetchSubscriptionModels(subProvider);
  }, [subProvider, fetchSubscriptionModels]);

  const effectiveModels = isSub ? dynamicModels : meta.models;
  const knownModel = effectiveModels.some((m) => m.id === model);
  const [custom, setCustom] = useState(effectiveModels.length > 0 && !knownModel);

  useEffect(() => {
    setCustom(effectiveModels.length > 0 && Boolean(model) && !knownModel);
  }, [meta.id, knownModel, effectiveModels.length, model]);

  const handleRefresh = () => {
    subscriptions?.refresh();
    if (subProvider) fetchSubscriptionModels(subProvider);
  };

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      {meta.id === "apple" ? (
        <p className="text-xs text-muted-foreground">
          {apple.available
            ? meta.note
            : apple.reason ?? "此设备不支持 Apple 智能。"}
        </p>
      ) : isSub ? (
        modelsLoading ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card/40 px-3 py-2.5 text-xs text-muted-foreground">
            <RefreshCw className="size-3.5 animate-spin" />
            <span>正在从本地 {meta.id === "chatgpt" ? "Codex CLI" : "Antigravity CLI"} 获取可用模型…</span>
          </div>
        ) : effectiveModels.length > 0 ? (
          <>
            <SelectField
              label="模型"
              value={custom ? CUSTOM : model || effectiveModels[0].id}
              options={[
                ...effectiveModels.map((m) => ({ value: m.id, label: m.label })),
                { value: CUSTOM, label: "自定义…" },
              ]}
              onChange={(v) => {
                if (v === CUSTOM) {
                  setCustom(true);
                } else {
                  setCustom(false);
                  setConfig({ llm: { provider: meta.id, model: v } });
                }
              }}
            />
            {custom && (
              <TextField
                label="自定义模型 ID"
                hint={
                  meta.id === "antigravity"
                    ? "填写 Antigravity 模型标识（可在终端运行 agy models 查看）。"
                    : "填写当前订阅账号支持的精确模型 ID。"
                }
                value={model}
                onChange={(v) => setConfig({ llm: { provider: meta.id, model: v } })}
              />
            )}
          </>
        ) : (
          <TextField
            label="模型 ID（留空则使用账号默认模型）"
            hint={modelsError ?? "未获取到实时模型列表，可点击下方「重新检测」或直接输入模型 ID。"}
            value={model === "default" ? "" : model}
            placeholder="留空使用订阅默认模型"
            onChange={(v) => setConfig({ llm: { provider: meta.id, model: v.trim() } })}
          />
        )
      ) : effectiveModels.length > 0 ? (
        <>
          <SelectField
            label="模型"
            value={custom ? CUSTOM : model}
            options={[
              ...effectiveModels.map((m) => ({ value: m.id, label: m.label })),
              { value: CUSTOM, label: "自定义…" },
            ]}
            onChange={(v) => {
              if (v === CUSTOM) {
                setCustom(true);
              } else {
                setCustom(false);
                setConfig({ llm: { provider: meta.id, model: v } });
              }
            }}
          />
          {custom && (
            <TextField
              label="自定义模型 ID"
              hint={
                meta.id === "gateway"
                  ? "使用 provider/model 格式，例如 anthropic/claude-sonnet-4-6。"
                  : "填写该服务商对应的精确模型 ID。"
              }
              value={model}
              onChange={(v) => setConfig({ llm: { provider: meta.id, model: v } })}
            />
          )}
        </>
      ) : null}

      {isSub && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/50 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium text-foreground/90">
              <span
                className={`size-2 rounded-full ${
                  subState?.loading
                    ? "bg-muted-foreground/60"
                    : subState?.available
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                }`}
              />
              {subState?.loading
                ? "正在检测本地 CLI…"
                : subState?.available
                  ? `${meta.id === "chatgpt" ? "Codex CLI" : "Antigravity CLI"} 已就绪`
                  : `未检测到 ${meta.id === "chatgpt" ? "Codex CLI" : "Antigravity CLI"}`}
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={subState?.loading || modelsLoading}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-1 text-[11px] text-muted-foreground transition hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw
                className={`size-3 ${subState?.loading || modelsLoading ? "animate-spin" : ""}`}
              />
              重新检测
            </button>
          </div>
          <p className="leading-relaxed text-muted-foreground">
            {subState?.reason ?? meta.note}
            {meta.docsUrl && (
              <>
                {" "}
                <a
                  href={meta.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-foreground"
                >
                  安装与登录指南 →
                </a>
              </>
            )}
          </p>
        </div>
      )}

      {meta.auth === "key" && meta.secretName && (
        <SecretField
          label={`${meta.label} API Key`}
          hint={
            meta.keyUrl ? (
              <>
                用于模型思考与回复。{" "}
                <a href={meta.keyUrl} target="_blank" rel="noreferrer" className="underline hover:text-foreground">
                  获取密钥 →
                </a>
              </>
            ) : (
              "用于模型思考与回复。"
            )
          }
          present={data.secrets[meta.secretName]}
          onSave={(v) => setSecret(meta.secretName!, v)}
        />
      )}
    </div>
  );
}

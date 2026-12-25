import { useEffect, useState, type ComponentType } from "react";
import {
  User,
  Mic,
  Palette,
  Blocks,
  Brain,
  Cpu,
  AudioLines,
  AudioWaveform,
  MessageSquare,
  ShieldCheck,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "../ui/button";
import type { PublicConfig } from "../../../../main/config/schema";
import type {
  DeepPartial,
  OpenDexConfig,
  SecretName,
} from "../../../../main/config/schema";
import type { MemoryCategory, MemoryItem } from "../../../../main/memory/store";
import {
  SecretField,
  SegmentedControl,
  SelectField,
  TextArea,
  TextField,
} from "../ui/fields";
import { useSystemVoices } from "@/lib/use-system-voices";
import {
  REALTIME_MODELS,
  getRealtimeModelMeta,
} from "../../../../main/config/realtime-models";
import { ThemePicker } from "@/components/themes/theme-picker";
import { SKILL_METAS } from "@skills/metas";
import {
  ProviderPicker,
  defaultModelFor,
  useAppleAvailability,
  useSubscriptionAvailability,
} from "@/components/llm/provider-picker";

export interface SectionProps {
  data: PublicConfig;
  setConfig: (patch: DeepPartial<OpenDexConfig>) => void;
  setSecret: (name: SecretName, value: string) => void;
  resetConfig: () => Promise<void>;
}

// A labelled control with an inline toggle/segmented control on the right.
function ToggleRow({
  title,
  description,
  children,
}: {
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-sm font-medium text-foreground/90">{title}</div>
        <div className="text-xs text-muted-foreground">{description}</div>
      </div>
      {children}
    </div>
  );
}

function AssistantSection({ data, setConfig }: SectionProps) {
  const { config } = data;
  return (
    <>
      <TextField
        label="名称"
        hint="助手称呼自己的名字。"
        value={config.assistant.name}
        onChange={(v) => setConfig({ assistant: { name: v } })}
      />
      <SelectField
        label="对你的称呼"
        hint="控制敬称方式。选择「中性」则不使用任何性别敬称。"
        value={config.assistant.userGender}
        options={[
          { value: "unspecified", label: "中性 — 不使用敬称" },
          { value: "male", label: "“先生”" },
          { value: "female", label: "“女士”" },
        ]}
        onChange={(v) => setConfig({ assistant: { userGender: v } })}
      />
      <TextField
        label="唤醒词"
        hint="用于 Web Speech 唤醒模式。"
        value={config.assistant.wakeWord}
        onChange={(v) => setConfig({ assistant: { wakeWord: v } })}
      />
      <TextArea
        label="人格设定（自定义系统提示词）"
        hint="替换内置人格。语音输出规范（简洁回复、无 Markdown 等）及称呼偏好始终保留。留空则使用默认设定。"
        value={config.assistant.persona}
        placeholder="例如：你是 Dex，一个温暖、简洁、直截了当的桌面语音助手。"
        onChange={(v) => setConfig({ assistant: { persona: v } })}
      />
    </>
  );
}

function VoiceModeSection({ data, setConfig, setSecret }: SectionProps) {
  const { config, secrets } = data;
  const modelMeta = getRealtimeModelMeta(config.realtime.model);
  return (
    <>
      <SegmentedControl
        value={config.voice.mode}
        options={[
          { value: "pipeline", label: "经典流水线" },
          { value: "realtime", label: "实时语音" },
        ]}
        onChange={(v) => setConfig({ voice: { mode: v } })}
      />
      <div className="text-xs text-muted-foreground">
        {config.voice.mode === "pipeline"
          ? "独立的唤醒词、语音识别、语言模型和语音合成 — 每个环节都提供免费离线选项。"
          : "单一语音对语音模型同时负责聆听、思考与播报，交互最自然、延迟最低；需要 Vercel AI Gateway 密钥。单次会话最长 25 分钟，唤醒词可无缝重连。桌面控制仍由你的语言模型执行。"}
      </div>
      {config.voice.mode === "realtime" && (
        <>
          <SecretField
            label="Vercel AI Gateway 密钥"
            hint="实时语音会话通过 Gateway 连接，与 Gateway 模型服务商共用同一密钥。"
            present={secrets.AI_GATEWAY_API_KEY}
            onSave={(v) => setSecret("AI_GATEWAY_API_KEY", v)}
          />
          <SelectField
            label="实时模型"
            value={config.realtime.model}
            options={REALTIME_MODELS.map((m) => ({ value: m.id, label: m.label }))}
            hint={modelMeta?.blurb}
            onChange={(v) => {
              const meta = getRealtimeModelMeta(v);
              setConfig({
                realtime: {
                  ...config.realtime,
                  model: v,
                  // Reset to the new model's first voice ("" = model default).
                  voice: meta?.voices[0]?.id ?? "",
                },
              });
            }}
          />
          {modelMeta && modelMeta.voices.length > 0 && (
            <SelectField
              label="音色"
              value={config.realtime.voice}
              options={modelMeta.voices.map((v) => ({ value: v.id, label: v.label }))}
              onChange={(v) => setConfig({ realtime: { ...config.realtime, voice: v } })}
            />
          )}
          <SelectField
            label="静默自动挂断"
            hint="无人说话时保持连接的时间，超时后自动回到唤醒词待机。实时会话按分钟计费，较短时间更省费用。"
            value={String(config.realtime.idleDisconnectSec)}
            options={[
              { value: "10", label: "10 秒" },
              { value: "30", label: "30 秒" },
              { value: "60", label: "1 分钟" },
              { value: "180", label: "3 分钟" },
            ]}
            onChange={(v) =>
              setConfig({ realtime: { ...config.realtime, idleDisconnectSec: Number(v) } })
            }
          />
        </>
      )}
    </>
  );
}

function VoiceInputSection({ data, setConfig, setSecret }: SectionProps) {
  const { config, secrets } = data;
  const realtimeActive = config.voice.mode === "realtime";
  return (
    <>
      <SelectField
        label="如何开始聆听"
        hint={
          realtimeActive
            ? "在实时语音模式下，此选项用于触发并建立会话。"
            : "按键说话和 Vosk 均无需付费密钥。"
        }
        value={config.voiceInput.wakeMode}
        options={[
          { value: "manual", label: "按键说话（点击 / ⌘⇧Space）" },
          { value: "vosk", label: "唤醒词（Vosk — 免费离线）" },
          { value: "webspeech", label: "唤醒词（Web Speech — 浏览器）" },
        ]}
        onChange={(v) => setConfig({ voiceInput: { ...config.voiceInput, wakeMode: v } })}
      />
      {/* Transcription is the realtime model's job in realtime mode — these
          pipeline-only controls hide rather than sit disabled. */}
      {!realtimeActive && (
        <>
          <SelectField
            label="语音转文字（STT）"
            hint="本地 Whisper 与本地 Vosk 免费且离线（首次需下载模型）。"
            value={config.voiceInput.sttProvider}
            options={[
              { value: "whisper-local", label: "本地 Whisper（免费离线）" },
              { value: "vosk-local", label: "本地 Vosk（免费离线、快速）" },
              { value: "openai", label: "OpenAI Whisper（云端）" },
              { value: "webspeech", label: "Web Speech（浏览器）" },
            ]}
            onChange={(v) => setConfig({ voiceInput: { ...config.voiceInput, sttProvider: v } })}
          />
          {config.voiceInput.sttProvider === "openai" && (
            <SecretField
              label="OpenAI API Key"
              hint="在主进程中用于将录音转为文字。"
              present={secrets.OPENAI_API_KEY}
              onSave={(v) => setSecret("OPENAI_API_KEY", v)}
            />
          )}
          {config.voiceInput.sttProvider === "whisper-local" && (
            <SelectField
              label="Whisper 模型"
              hint="多语言模型支持中英文自动识别；模型越大识别越准确，但下载体积更大、CPU 推理更慢。"
              value={config.voiceInput.whisperModel}
              options={[
                { value: "Xenova/whisper-tiny", label: "tiny 多语言（中英文，约 75MB）" },
                { value: "Xenova/whisper-base", label: "base 多语言（中英文，约 145MB，推荐）" },
                { value: "Xenova/whisper-small", label: "small 多语言（中英文，约 480MB）" },
                { value: "Xenova/whisper-base.en", label: "base.en（仅英文，约 145MB）" },
              ]}
              onChange={(v) =>
                setConfig({ voiceInput: { ...config.voiceInput, whisperModel: v } })
              }
            />
          )}
          {(config.voiceInput.wakeMode === "webspeech" ||
            config.voiceInput.sttProvider === "webspeech") && (
            <SelectField
              label="Web Speech 识别语言"
              hint="中文（zh-CN）模式同时支持识别常见英文词汇；纯英文对话可切换为 en-US。"
              value={config.voiceInput.speechLang ?? "zh-CN"}
              options={[
                { value: "zh-CN", label: "中文 / 中英混合 (zh-CN)" },
                { value: "en-US", label: "English (en-US)" },
              ]}
              onChange={(v) =>
                setConfig({ voiceInput: { ...config.voiceInput, speechLang: v } })
              }
            />
          )}
        </>
      )}
    </>
  );
}

function AppearanceSection({ data, setConfig }: SectionProps) {
  const { config } = data;
  return (
    <>
      <ThemePicker
        value={config.appearance.theme}
        onChange={(id) => setConfig({ appearance: { theme: id } })}
      />
      <ToggleRow
        title="工具活动提示"
        description="助手执行任务时，在顶部悬浮层实时显示正在调用的工具。"
      >
        <SegmentedControl
          value={config.appearance.showToolActivity ? "on" : "off"}
          options={[
            { value: "on", label: "开启" },
            { value: "off", label: "关闭" },
          ]}
          onChange={(v) => setConfig({ appearance: { showToolActivity: v === "on" } })}
        />
      </ToggleRow>
      <HotkeyField
        label="呼出快捷键"
        hint="在任意界面显示 / 隐藏 OpenDex 的全局快捷键（类似 Spotlight）。"
        value={config.hotkeys.summon}
        onChange={(accelerator) => setConfig({ hotkeys: { summon: accelerator } })}
      />
    </>
  );
}

// Captures a key chord and stores it as an Electron accelerator string
// ("CommandOrControl+Shift+Space"). Focus the box and press the combination.
function HotkeyField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (accelerator: string) => void;
}) {
  const [capturing, setCapturing] = useState(false);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.preventDefault();
    const key = e.key;
    // Ignore lone modifier presses — wait for a real key.
    if (["Control", "Shift", "Alt", "Meta"].includes(key)) return;
    const parts: string[] = [];
    if (e.metaKey || e.ctrlKey) parts.push("CommandOrControl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    const main =
      key === " "
        ? "Space"
        : key.length === 1
          ? key.toUpperCase()
          : key;
    parts.push(main);
    onChange(parts.join("+"));
    setCapturing(false);
  };

  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-sm font-medium text-foreground/90">{label}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      <button
        type="button"
        onClick={() => setCapturing(true)}
        onBlur={() => setCapturing(false)}
        onKeyDown={capturing ? onKeyDown : undefined}
        className="min-w-[160px] rounded-md border border-input bg-dex-surface/60 px-3 py-1.5 text-center font-mono text-xs text-foreground/90 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {capturing ? "请按下组合键…" : value}
      </button>
    </div>
  );
}

function SkillsSection({ data, setConfig }: SectionProps) {
  const { config } = data;
  return (
    <>
      {SKILL_METAS.map((skill) => {
        const enabled = skill.optIn
          ? config.skills.enabled[skill.id] === true
          : config.skills.enabled[skill.id] !== false;
        const permission = config.skills.permissions[skill.id] ?? "ask";
        return (
          <div key={skill.id} className="flex flex-col gap-2">
            <ToggleRow title={skill.label} description={skill.description}>
              <SegmentedControl
                value={enabled ? "on" : "off"}
                options={[
                  { value: "on", label: "开启" },
                  { value: "off", label: "关闭" },
                ]}
                onChange={(v) =>
                  setConfig({
                    skills: {
                      ...config.skills,
                      enabled: { ...config.skills.enabled, [skill.id]: v === "on" },
                    },
                  })
                }
              />
            </ToggleRow>
            {enabled && skill.sensitive && (
              <SelectField
                label="执行权限"
                value={permission}
                options={[
                  { value: "ask", label: "每次询问" },
                  { value: "always", label: "始终允许" },
                  { value: "never", label: "永不允许" },
                ]}
                onChange={(v) =>
                  setConfig({
                    skills: {
                      ...config.skills,
                      permissions: { ...config.skills.permissions, [skill.id]: v },
                    },
                  })
                }
              />
            )}
            {enabled && skill.id === "computer" && (
              <ToggleRow
                title="光标移动动画"
                description="平滑移动鼠标指针以便观察操作过程；关闭则瞬间跳转以获得最快速度。"
              >
                <SegmentedControl
                  value={config.computer.animateCursor ? "on" : "off"}
                  options={[
                    { value: "on", label: "开启" },
                    { value: "off", label: "关闭" },
                  ]}
                  onChange={(v) =>
                    setConfig({ computer: { animateCursor: v === "on" } })
                  }
                />
              </ToggleRow>
            )}
          </div>
        );
      })}
    </>
  );
}

function ModelSection({ data, setConfig, setSecret }: SectionProps) {
  const { config, secrets } = data;
  const apple = useAppleAvailability();
  const subscriptions = useSubscriptionAvailability();
  return (
    <>
      <ProviderPicker
        data={data}
        selected={config.llm.provider}
        onSelect={(id) =>
          // Keep the current model only if switching back to the same provider;
          // otherwise reset to that provider's default id.
          setConfig({
            llm: id === config.llm.provider ? { provider: id } : { provider: id, model: defaultModelFor(id) },
          })
        }
        setConfig={setConfig}
        setSecret={setSecret}
        apple={apple}
        subscriptions={subscriptions}
      />
      <SecretField
        label="Tavily API Key（网页搜索）"
        hint="可选 — 启用网页搜索工具。"
        present={secrets.TAVILY_API_KEY}
        onSave={(v) => setSecret("TAVILY_API_KEY", v)}
      />
    </>
  );
}

function TtsSection({ data, setConfig, setSecret }: SectionProps) {
  const { config, secrets } = data;
  const voices = useSystemVoices();
  return (
    <>
      <SegmentedControl
        value={config.tts.engine}
        options={[
          { value: "elevenlabs", label: "ElevenLabs" },
          { value: "system", label: "系统语音" },
        ]}
        onChange={(v) => setConfig({ tts: { engine: v } })}
      />
      {config.tts.engine === "elevenlabs" ? (
        <>
          <SecretField
            label="ElevenLabs API Key"
            present={secrets.ELEVENLABS_API_KEY}
            onSave={(v) => setSecret("ELEVENLABS_API_KEY", v)}
          />
          <TextField
            label="Voice ID"
            hint="来自你的 ElevenLabs 音色库。"
            value={config.tts.elevenLabs.voiceId}
            onChange={(v) =>
              setConfig({ tts: { elevenLabs: { ...config.tts.elevenLabs, voiceId: v } } })
            }
          />
          <TextField
            label="模型"
            value={config.tts.elevenLabs.modelId}
            onChange={(v) =>
              setConfig({ tts: { elevenLabs: { ...config.tts.elevenLabs, modelId: v } } })
            }
          />
        </>
      ) : (
        <SelectField
          label="系统语音"
          hint={voices.length ? undefined : "正在加载可用语音…"}
          value={config.tts.system.voiceURI ?? ""}
          options={[
            { value: "", label: "系统默认" },
            ...voices.map((v) => ({ value: v.voiceURI, label: v.label })),
          ]}
          onChange={(v) =>
            setConfig({ tts: { system: { ...config.tts.system, voiceURI: v || null } } })
          }
        />
      )}
    </>
  );
}

function GreetingSection({ data, setConfig }: SectionProps) {
  const { config } = data;
  return (
    <>
      <SelectField
        label="主动问候"
        hint="首次唤醒助手时播报的开场白。"
        value={config.greeting.mode}
        options={[
          { value: "example", label: "示例简报（演示）" },
          { value: "custom", label: "自定义提示词" },
          { value: "none", label: "无 — 直接聆听" },
        ]}
        onChange={(v) => setConfig({ greeting: { ...config.greeting, mode: v } })}
      />
      {config.greeting.mode === "custom" && (
        <TextArea
          label="自定义问候提示词"
          hint="用于生成开场语音问候的指令，可包含希望参考的上下文。"
          value={config.greeting.customPrompt}
          placeholder="例如：向我问好，总结今日日程，并给出重点工作建议…"
          onChange={(v) => setConfig({ greeting: { ...config.greeting, customPrompt: v } })}
        />
      )}
    </>
  );
}

function PrivacySection({ data }: SectionProps) {
  return (
    <>
      <div className="rounded-lg border border-border bg-card/40 p-3 text-xs leading-relaxed text-muted-foreground">
        已彻底移除所有遥测与匿名统计服务（Google Analytics）。除你主动配置的模型调用及你明确启用的技能外，应用不会向任何第三方服务器回传数据。
      </div>
      <div className="text-xs text-muted-foreground">
        {data.encryptionAvailable
          ? "API 密钥已通过系统钥匙串加密保存。"
          : "警告：系统钥匙串不可用 — API 密钥仅以混淆方式存储，未加密。"}
      </div>
    </>
  );
}

function ResetSection({ data, resetConfig }: SectionProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const onReset = async () => {
    setBusy(true);
    try {
      await resetConfig();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <>
      <div className="text-sm text-muted-foreground">
        将所有设置恢复为默认值并重新运行首次引导。此操作会清除助手名称、主题、语音、模型和技能配置
        {data.encryptionAvailable ? "，并移除应用内保存的所有 API 密钥" : ""}
        ，且无法撤销。
      </div>
      {confirming ? (
        <div className="flex items-center gap-2">
          <Button variant="destructive" onClick={onReset} disabled={busy}>
            {busy ? "正在重置…" : "确认重置全部设置"}
          </Button>
          <Button
            variant="outline"
            onClick={() => setConfirming(false)}
            disabled={busy}
          >
            取消
          </Button>
        </div>
      ) : (
        <div>
          <Button variant="destructive" onClick={() => setConfirming(true)}>
            恢复默认设置
          </Button>
        </div>
      )}
    </>
  );
}

const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  profile: "个人资料",
  preference: "偏好",
  habit: "习惯",
  goal: "目标",
  fact: "事实",
};

function MemorySection() {
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [draft, setDraft] = useState("");
  const [category, setCategory] = useState<MemoryCategory>("fact");

  const reload = () => {
    window.opendex
      .listMemories()
      .then(setItems)
      .catch(() => {});
  };

  useEffect(() => {
    reload();
  }, []);

  const onAdd = async () => {
    const text = draft.trim();
    if (!text) return;
    await window.opendex.addMemory(text, category);
    setDraft("");
    reload();
  };

  const onDelete = async (id: string) => {
    await window.opendex.deleteMemory(id);
    reload();
  };

  const onClear = async () => {
    await window.opendex.clearMemories();
    reload();
  };

  return (
    <>
      <div className="text-xs leading-relaxed text-muted-foreground">
        助手会在日常对话中自动记住你的偏好、习惯、背景与目标，并在每次会话中自然运用（全部仅保存在本机）。你也可以在这里手动添加或删除记忆。
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void onAdd();
            }}
            placeholder="例如：我平时习惯用中文交流、喜欢简洁直接的回答…"
            className="flex-1 rounded-lg border border-input bg-card/40 px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-ring"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryCategory)}
            className="rounded-lg border border-input bg-card/40 px-2.5 py-2 text-xs text-foreground outline-none focus:border-ring"
          >
            {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((k) => (
              <option key={k} value={k}>
                {MEMORY_CATEGORY_LABELS[k]}
              </option>
            ))}
          </select>
          <Button type="button" disabled={!draft.trim()} onClick={() => void onAdd()}>
            添加
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
          暂无已保存的记忆。和助手聊天时，它会自动记住你的重要信息。
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card/40 px-3 py-2.5 text-sm"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-foreground/90">{item.content}</span>
                <span className="text-[11px] text-muted-foreground">
                  {MEMORY_CATEGORY_LABELS[item.category] ?? item.category}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void onDelete(item.id)}
                aria-label="删除记忆"
                title="删除记忆"
                className="shrink-0 rounded-md p-1 text-muted-foreground transition hover:bg-destructive/15 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
          <div className="pt-1">
            <Button variant="outline" size="sm" onClick={() => void onClear()}>
              清空全部记忆
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export interface SettingsSection {
  id: string;
  label: string;
  Icon: LucideIcon;
  Component: ComponentType<SectionProps>;
  /** Hide this section for the current config (e.g. TTS in realtime mode). */
  hidden?: (data: PublicConfig) => boolean;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: "assistant", label: "助手", Icon: User, Component: AssistantSection },
  { id: "memory", label: "个人记忆", Icon: Brain, Component: MemorySection },
  { id: "voice-mode", label: "语音模式", Icon: AudioWaveform, Component: VoiceModeSection },
  { id: "voice-input", label: "语音输入", Icon: Mic, Component: VoiceInputSection },
  { id: "appearance", label: "外观与主题", Icon: Palette, Component: AppearanceSection },
  { id: "skills", label: "技能与工具", Icon: Blocks, Component: SkillsSection },
  { id: "model", label: "语言模型", Icon: Cpu, Component: ModelSection },
  {
    id: "tts",
    label: "语音播报 (TTS)",
    Icon: AudioLines,
    Component: TtsSection,
    // The realtime model speaks with its own voice — the TTS engine is unused.
    hidden: (data) => data.config.voice.mode === "realtime",
  },
  { id: "greeting", label: "开场问候", Icon: MessageSquare, Component: GreetingSection },
  { id: "privacy", label: "隐私与安全", Icon: ShieldCheck, Component: PrivacySection },
  { id: "reset", label: "重置", Icon: RotateCcw, Component: ResetSection },
];

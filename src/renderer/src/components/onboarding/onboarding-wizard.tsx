import { useState } from "react";
import type {
  DeepPartial,
  LlmProvider,
  OpenDexConfig,
  PublicConfig,
  SecretName,
} from "../../../../main/config/schema";
import {
  SecretField,
  SegmentedControl,
  SelectField,
  TextArea,
  TextField,
} from "../ui/fields";
import {
  ProviderPicker,
  defaultModelFor,
  isProviderReady,
  useAppleAvailability,
  useSubscriptionAvailability,
} from "@/components/llm/provider-picker";
import { useSystemVoices } from "@/lib/use-system-voices";
import { ThemePicker } from "@/components/themes/theme-picker";
import {
  REALTIME_MODELS,
  getRealtimeModelMeta,
} from "../../../../main/config/realtime-models";
import { AudioWaveform, Dot, Pencil, SlidersHorizontal } from "lucide-react";

interface Step {
  key: string;
  title: string;
  subtitle: string;
  render: () => React.ReactNode;
}

/** One selectable card in the voice-mode fork step. */
function VoiceModeCard({
  selected,
  onSelect,
  Icon,
  title,
  blurb,
}: {
  selected: boolean;
  onSelect: () => void;
  Icon: typeof AudioWaveform;
  title: string;
  blurb: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
        selected
          ? "border-white/60 bg-white/10"
          : "border-white/10 bg-white/[0.03] hover:border-white/25"
      }`}
    >
      <Icon className="mt-0.5 size-5 shrink-0 text-white/70" />
      <span>
        <span className="block text-sm font-medium text-white">{title}</span>
        <span className="mt-1 block text-xs leading-relaxed text-white/50">{blurb}</span>
      </span>
    </button>
  );
}

/** Inline, auto-sizing name field rendered mid-sentence ("…my name is Dex").
 *  The bright text, dashed underline, blinking caret (autofocus) and pencil all
 *  signal it's editable without a separate label. */
function EditableName({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <span className="relative inline-flex items-center align-baseline">
      <input
        spellCheck={false}
        aria-label="助手名称"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        className="[field-sizing:content] min-w-[1ch] max-w-[10ch] border-b-2 border-dashed border-white/40 bg-transparent text-center font-semibold text-white caret-white outline-none transition-colors focus:border-solid focus:border-white"
      />
      <Pencil className="pointer-events-none ml-1.5 size-4 text-white/40" />
    </span>
  );
}

export function OnboardingWizard({
  data,
  setConfig,
  setSecret,
  onComplete,
}: {
  data: PublicConfig;
  setConfig: (patch: DeepPartial<OpenDexConfig>) => void;
  setSecret: (name: SecretName, value: string) => void;
  onComplete: () => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  // No default provider: start with none chosen so the user makes a deliberate
  // pick before continuing past the model step.
  const [chosenProvider, setChosenProvider] = useState<LlmProvider | null>(null);
  const apple = useAppleAvailability();
  const subscriptions = useSubscriptionAvailability();
  const { config, secrets } = data;
  const voices = useSystemVoices();

  const steps: Step[] = [
    {
      key: "welcome",
      title: "",
      subtitle: "",
      render: () => (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
          <Dot className="size-24 text-white animate-pulse" />
          <p className="text-3xl font-medium leading-relaxed text-white/45">
            你好，我是{" "}
            <EditableName
              value={config.assistant.name}
              // The name doubles as the wake word; power users can split them
              // later in Settings.
              onChange={(v) => setConfig({ assistant: { name: v, wakeWord: v } })}
            />
          </p>
          <p className="text-xs text-white/20">你可以随时在设置中修改我的名字。</p>
        </div>
      ),
    },
    {
      key: "llm",
      title: "语言模型",
      subtitle: "选择思考所用的模型 — 支持 ChatGPT / Antigravity 订阅、免费端侧模型或自带 API Key。",
      render: () => (
        <ProviderPicker
          data={data}
          selected={chosenProvider}
          onSelect={(id) => {
            setChosenProvider(id);
            setConfig({ llm: { provider: id, model: defaultModelFor(id) } });
          }}
          setConfig={setConfig}
          setSecret={setSecret}
          apple={apple}
          subscriptions={subscriptions}
        />
      ),
    },
    {
      key: "voicemode",
      title: "对话模式",
      subtitle: "两种与 OpenDex 对话的方式，随时可在设置中切换。",
      render: () => (
        <div className="flex flex-col gap-3">
          <VoiceModeCard
            selected={config.voice.mode === "pipeline"}
            onSelect={() => setConfig({ voice: { mode: "pipeline" } })}
            Icon={SlidersHorizontal}
            title="经典流水线"
            blurb="独立的唤醒词、语音转文字、语言模型与语音合成。每个环节都提供免费离线选项，并可精细控制。"
          />
          <VoiceModeCard
            selected={config.voice.mode === "realtime"}
            onSelect={() => setConfig({ voice: { mode: "realtime" } })}
            Icon={AudioWaveform}
            title="实时语音"
            blurb="单一语音对语音模型直接聆听并回复，交互最自然、响应最快。需要 Vercel AI Gateway 密钥；桌面控制仍通过你的语言模型执行。"
          />
        </div>
      ),
    },
    ...(config.voice.mode === "realtime"
      ? [
          {
            key: "realtime",
            title: "实时语音",
            subtitle: "选择实时对话模型，以及触发对话的方式。",
            render: () => {
              const realtimeMeta = getRealtimeModelMeta(config.realtime.model);
              return (
                <>
                  <SecretField
                    label="Vercel AI Gateway 密钥"
                    hint="实时语音会话通过 Gateway 连接（与 Gateway 模型服务商共用同一密钥）。"
                    present={secrets.AI_GATEWAY_API_KEY}
                    onSave={(v) => setSecret("AI_GATEWAY_API_KEY", v)}
                  />
                  <SelectField
                    label="实时模型"
                    hint={realtimeMeta?.blurb}
                    value={config.realtime.model}
                    options={REALTIME_MODELS.map((m) => ({ value: m.id, label: m.label }))}
                    onChange={(v) => {
                      const meta = getRealtimeModelMeta(v);
                      setConfig({
                        realtime: {
                          ...config.realtime,
                          model: v,
                          voice: meta?.voices[0]?.id ?? "",
                        },
                      });
                    }}
                  />
                  {realtimeMeta && realtimeMeta.voices.length > 0 && (
                    <SelectField
                      label="音色"
                      value={config.realtime.voice}
                      options={realtimeMeta.voices.map((v) => ({
                        value: v.id,
                        label: v.label,
                      }))}
                      onChange={(v) =>
                        setConfig({ realtime: { ...config.realtime, voice: v } })
                      }
                    />
                  )}
                  <SelectField
                    label="如何开始对话"
                    hint="通过唤醒词或按键说话建立会话；静默一段时间后自动挂断。"
                    value={config.voiceInput.wakeMode}
                    options={[
                      { value: "manual", label: "按键说话（点击 / ⌘⇧Space）" },
                      { value: "vosk", label: "唤醒词（Vosk — 免费离线）" },
                      { value: "webspeech", label: "唤醒词（浏览器 Web Speech）" },
                    ]}
                    onChange={(v) =>
                      setConfig({ voiceInput: { ...config.voiceInput, wakeMode: v } })
                    }
                  />
                  <p className="text-xs text-white/40">
                    实时会话由服务商按分钟计费，单次最长 25 分钟 — 再次说出唤醒词即可无缝重连。
                  </p>
                </>
              );
            },
          } satisfies Step,
        ]
      : [
    {
      key: "voice",
      title: "语音播报",
      subtitle: "选择 OpenDex 回复你时使用的声音。",
      render: () => (
        <>
          <SegmentedControl
            value={config.tts.engine}
            options={[
              { value: "elevenlabs", label: "ElevenLabs" },
              { value: "system", label: "系统语音（免费）" },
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
                hint="默认使用深沉英式男声（George）。"
                value={config.tts.elevenLabs.voiceId}
                onChange={(v) =>
                  setConfig({ tts: { elevenLabs: { ...config.tts.elevenLabs, voiceId: v } } })
                }
              />
            </>
          ) : (
            <SelectField
              label="系统语音"
              hint={voices.length ? "使用操作系统内置语音合成，无需 API Key。" : "正在加载可用语音…"}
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
      ),
    },
    {
      key: "voiceinput",
      title: "语音输入",
      subtitle: "选择开始聆听的方式与语音识别引擎。",
      render: () => (
        <>
          <SelectField
            label="如何开始聆听"
            hint="按键说话与 Vosk 唤醒词均无需付费密钥。"
            value={config.voiceInput.wakeMode}
            options={[
              { value: "manual", label: "按键说话（点击 / ⌘⇧Space）" },
              { value: "vosk", label: "唤醒词（Vosk — 免费离线）" },
              { value: "webspeech", label: "唤醒词（浏览器 Web Speech）" },
            ]}
            onChange={(v) => setConfig({ voiceInput: { ...config.voiceInput, wakeMode: v } })}
          />
          <SelectField
            label="语音转文字（STT）"
            hint="本地引擎免费且离线（首次使用需下载一次模型）。"
            value={config.voiceInput.sttProvider}
            options={[
              { value: "whisper-local", label: "本地 Whisper（免费离线）" },
              { value: "vosk-local", label: "本地 Vosk（免费离线）" },
              { value: "openai", label: "OpenAI Whisper（云端）" },
              { value: "webspeech", label: "Web Speech（浏览器）" },
            ]}
            onChange={(v) => setConfig({ voiceInput: { ...config.voiceInput, sttProvider: v } })}
          />
          {config.voiceInput.sttProvider === "openai" && (
            <SecretField
              label="OpenAI API Key"
              present={secrets.OPENAI_API_KEY}
              onSave={(v) => setSecret("OPENAI_API_KEY", v)}
            />
          )}
        </>
      ),
    },
        ]),
    {
      key: "appearance",
      title: "语音动效主题",
      subtitle: "选择 OpenDex 在聆听与播报时的界面风格。",
      render: () => (
        <ThemePicker
          value={config.appearance.theme}
          onChange={(id) => setConfig({ appearance: { theme: id } })}
        />
      ),
    },
    {
      key: "greeting",
      title: "开场问候",
      subtitle: "每次会话首次唤醒 OpenDex 时的主动问候。",
      render: () => (
        <>
          <SelectField
            label="主动问候"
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
              hint="指定它应该说什么，可包含希望参考的上下文信息。"
              value={config.greeting.customPrompt}
              placeholder="例如：向我问好，并简要总结今天的重点事项…"
              onChange={(v) => setConfig({ greeting: { ...config.greeting, customPrompt: v } })}
            />
          )}
          {config.greeting.mode === "example" && (
            <p className="text-xs text-white/40">
              内置示例产品指标简报，方便你立即体验语音播报效果，随时可切换为自定义提示词。
            </p>
          )}
        </>
      ),
    },
  ];

  const step = steps[stepIndex];
  const isLast = stepIndex === steps.length - 1;
  // Block advancing past the model step until a provider is chosen and usable,
  // and past the realtime step until the gateway key is saved.
  const blocked =
    (step.key === "llm" && !isProviderReady(data, chosenProvider, apple, subscriptions)) ||
    (step.key === "realtime" && !secrets.AI_GATEWAY_API_KEY);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0a] p-0 md:p-6">
      {/* Frameless title bar: a draggable strip across the top, inset from the
          corner controls (brand mark, settings gear) so they stay clickable. */}
      {window.opendex.platform === "darwin" && (
        <div className="titlebar-drag fixed inset-x-[72px] top-0 z-30 h-9" />
      )}

      <div className="flex w-full h-full md:h-auto md:max-h-[85vh] md:max-w-md flex-1 flex-col gap-5 overflow-hidden px-6 pt-6 md:rounded-2xl md:border md:border-white/10 md:bg-[#0e0e0e] md:px-7 md:pt-7 md:shadow-2xl">
        <div className="flex gap-1.5 mt-8 md:mt-0">
          {steps.map((s, i) => (
            <div
              key={s.key}
              className={`h-1 flex-1 rounded-full transition ${i <= stepIndex ? "bg-white" : "bg-white/10"
                }`}
            />
          ))}
        </div>

        {step.title && (
          <div>
            <h2 className="text-xl font-semibold text-white">{step.title}</h2>
            <p className="mt-1 text-sm text-white/50">{step.subtitle}</p>
          </div>
        )}

        {/* Scrollable body with an overlaid, blurred bottom bar: content scrolls
            *under* the bar, which stays pinned to the bottom of the card. */}
        <div className="relative -mx-6 min-h-0 flex-1 md:-mx-7">
          <div className="h-full overflow-y-auto px-6 pb-20 md:px-7">
            <div className="flex flex-1 min-h-full flex-col gap-4">{step.render()}</div>
          </div>

          {/* Fade so scrolling content dissolves into the bar instead of clipping. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[64px] h-10 bg-gradient-to-t from-[#0a0a0a] to-transparent md:from-[#0e0e0e]" />

          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-white/10 bg-[#0a0a0a]/80 px-6 py-4 backdrop-blur-md md:bg-[#0e0e0e]/80 md:px-7">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="rounded-full px-4 py-2 text-sm text-white/50 transition enabled:hover:text-white disabled:opacity-0"
            >
              上一步
            </button>
            <button
              type="button"
              disabled={blocked}
              onClick={() => (isLast ? onComplete() : setStepIndex((i) => i + 1))}
              className="rounded-full bg-white px-6 py-2 text-sm font-medium text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isLast ? "开始使用 OpenDex" : "下一步"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

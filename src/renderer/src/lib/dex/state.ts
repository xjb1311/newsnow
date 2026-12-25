export type DexStatus =
  | "idle" // very brief — before auto-engage fires
  | "listening_wake" // continuous recognition waiting for the wake word
  | "active_listening" // captured wake word, listening for command
  | "follow_up_listening" // listening for a follow-up turn after a reply
  | "thinking" // querying the agent
  | "speaking" // audio playing
  | "muted" // wake-word loop paused
  | "error" // unrecoverable error
  | "unsupported"; // browser doesn't support SpeechRecognition

export interface TranscriptTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export const STATUS_LABELS: Record<DexStatus, string> = {
  idle: "正在初始化…",
  listening_wake: "待命中…",
  active_listening: "正在聆听…",
  follow_up_listening: "还有什么需要帮忙的吗？",
  thinking: "思考中…",
  speaking: "播报中…",
  muted: "已静音",
  error: "出了点问题",
  unsupported: "当前环境不支持语音识别",
};

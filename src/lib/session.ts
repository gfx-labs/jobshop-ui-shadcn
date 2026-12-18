import type { SessionEvent } from "./rpc.d.ts";

export interface PendingMessage {
  id: string;
  text: string;
  attachments: string[];
  state: "sending" | "queued";
}

export type TranscriptRow = SessionEvent & {
  key: string;
  pending?: PendingMessage;
};

const SHOWN_TYPES = new Set(["turn_start", "text", "tool", "image", "reasoning"]);

export function isShownFrame(frame: SessionEvent): boolean {
  return SHOWN_TYPES.has(frame.type) || !!frame.error;
}

// Coalesces streamed text/reasoning chunks into stable rows and updates tool
// call rows in place while preserving keys across prepended history pages.
export function buildTranscriptRows(
  frames: SessionEvent[],
  pending: PendingMessage[],
  rowKeys: Map<number, string>,
): TranscriptRow[] {
  const out: TranscriptRow[] = [];
  const tools = new Map<string, TranscriptRow>();
  const delivered = new Set(frames.flatMap((frame) => (frame.messages || []).map((m) => m.id)));
  let textRow: TranscriptRow | undefined;
  let reasoningRow: TranscriptRow | undefined;

  for (const frame of frames) {
    if (frame.type === "text" && textRow) {
      textRow.text = (textRow.text || "") + (frame.text || "");
      if (frame.seq) {
        textRow.key = rowKeys.get(frame.seq) || textRow.key;
        rowKeys.set(frame.seq, textRow.key);
      }
      continue;
    }
    if (frame.type === "reasoning" && reasoningRow) {
      reasoningRow.text = (reasoningRow.text || "") + (frame.text || "");
      if (frame.seq) {
        reasoningRow.key = rowKeys.get(frame.seq) || reasoningRow.key;
        rowKeys.set(frame.seq, reasoningRow.key);
      }
      continue;
    }

    if (frame.type === "turn_start" || frame.type === "turn_end") {
      tools.clear();
    }
    if (frame.type !== "text") textRow = undefined;
    if (frame.type !== "reasoning") reasoningRow = undefined;

    if (frame.type === "tool" && frame.tool) {
      const prev = tools.get(frame.tool.id);
      if (prev) {
        prev.tool = { ...prev.tool!, ...frame.tool };
        if (frame.seq) {
          prev.key = rowKeys.get(frame.seq) || prev.key;
          rowKeys.set(frame.seq, prev.key);
        }
        if (frame.images?.length) prev.images = frame.images;
        continue;
      }
    }

    if (isShownFrame(frame)) {
      const key =
        (frame.seq ? rowKeys.get(frame.seq) : undefined) || `frame-${frame.seq ?? out.length}`;
      const row: TranscriptRow = { ...frame, key };
      if (frame.seq) rowKeys.set(frame.seq, key);
      out.push(row);
      if (frame.tool) tools.set(frame.tool.id, row);
      if (frame.type === "text") textRow = row;
      if (frame.type === "reasoning") reasoningRow = row;
    }
  }

  for (const msg of pending) {
    if (!delivered.has(msg.id)) {
      out.push({ session: "", type: "pending", key: msg.id, pending: msg });
    }
  }

  return out;
}

export function sessionActivity(frames: SessionEvent[], fallback = "idle"): string {
  for (let i = frames.length - 1; i >= 0; i--) {
    const frame = frames[i];
    if (frame.type === "turn_end" || frame.error) return "idle";
    if (["turn_start", "text", "tool", "image", "reasoning"].includes(frame.type)) return "working";
  }
  return fallback;
}

export type TurnPhase = { kind: "thinking" | "replying" } | { kind: "tool"; title: string };

const isToolRunning = (status: string) =>
  status !== "completed" && status !== "failed" && status !== "cancelled";

export function turnPhase(frames: SessionEvent[], busy = false): TurnPhase | null {
  let last: TurnPhase | null = null;
  const settled = new Set<string>();
  for (let i = frames.length - 1; i >= 0; i--) {
    const frame = frames[i];
    if (frame.type === "turn_end" || frame.error) return null;
    if (frame.type === "turn_start") return last ?? { kind: "thinking" };
    if (frame.type === "tool" && frame.tool) {
      if (isToolRunning(frame.tool.status) && !settled.has(frame.tool.id)) {
        return { kind: "tool", title: frame.tool.intent || frame.tool.title || "tool" };
      }
      settled.add(frame.tool.id);
      last ??= { kind: "thinking" };
    } else if (frame.type === "text" || frame.type === "image") {
      last ??= { kind: "replying" };
    } else if (frame.type === "reasoning") {
      last ??= { kind: "thinking" };
    }
  }
  return last ?? (busy ? { kind: "thinking" } : null);
}

export function turnLabel(phase: TurnPhase): string {
  return phase.kind === "tool"
    ? `Running ${phase.title}`
    : phase.kind === "thinking"
      ? "Thinking…"
      : "Replying…";
}

export type MessageRole = "human" | "agent" | "controller";

export function roleOf(row: TranscriptRow): MessageRole {
  if (row.pending) return "human";
  if (row.type === "turn_start") {
    return row.raw_prompt && row.messages?.length ? "human" : "controller";
  }
  return "agent";
}

export function senderOf(from: string): string {
  return !from || from === "admin" || from.startsWith("desk:") ? "You" : from;
}

export function rawExtra(raw: string, context?: string): string {
  const known = new Set(
    (context || "")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean),
  );
  return raw
    .split(/\n{2,}/)
    .filter((p) => !known.has(p.trim()))
    .join("\n\n")
    .trim();
}

const SYSTEM_HOLDERS = new Set(["controller", "admin"]);
export const holderSession = (holder?: string) =>
  holder && !SYSTEM_HOLDERS.has(holder) ? holder : "";

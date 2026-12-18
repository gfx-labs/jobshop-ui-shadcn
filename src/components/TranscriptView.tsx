import {
  AlertCircle,
  ArrowDown,
  Bot,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Loader2,
  Terminal,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { deskClient, type SessionEvent } from "@/lib/client";
import {
  buildTranscriptRows,
  isShownFrame,
  rawExtra,
  roleOf,
  senderOf,
  turnLabel,
  type PendingMessage,
  type TranscriptRow,
  type TurnPhase,
} from "@/lib/session";
import { cn } from "@/lib/utils";

const dataURL = (img: { mime_type: string; data: string }) =>
  `data:${img.mime_type};base64,${img.data}`;

interface TranscriptViewProps {
  sessionId: string;
  frames: SessionEvent[];
  pending: PendingMessage[];
  phase: TurnPhase | null;
  connection: string;
  streamError?: string;
  onOlder: (older: SessionEvent[]) => void;
  onJobshopLink?: (kind: "ticket" | "session", id: string) => void;
}

export function TranscriptView({
  sessionId,
  frames,
  pending,
  phase,
  connection,
  streamError,
  onOlder,
  onJobshopLink,
}: TranscriptViewProps) {
  const rowKeysRef = useRef(new Map<number, string>());
  const prevSessionRef = useRef(sessionId);
  if (prevSessionRef.current !== sessionId) {
    prevSessionRef.current = sessionId;
    rowKeysRef.current = new Map();
  }

  const rows = useMemo(
    () => buildTranscriptRows(frames, pending, rowKeysRef.current),
    [frames, pending],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [before, setBefore] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    setBefore(null);
    setHistoryError("");
    setLoadingOlder(false);
    setAtBottom(true);
  }, [sessionId]);

  useEffect(() => {
    if (before !== null) return;
    const first = frames.find((f) => f.first)?.first ?? frames.find((f) => f.seq)?.seq;
    if (first) setBefore(first);
  }, [frames, before]);

  // Follow bottom smoothly while user stays anchored near the end.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !atBottom) return;
    el.scrollTop = el.scrollHeight;
  }, [rows, phase, atBottom]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(distance < 80);
  }

  function jumpToBottom() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setAtBottom(true);
  }

  async function loadOlder() {
    if (before === null || before <= 1 || loadingOlder) return;
    setLoadingOlder(true);
    setHistoryError("");
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    let cursor = before;
    try {
      let collected: SessionEvent[] = [];
      do {
        const page = await deskClient.sessionEvents(sessionId, cursor, 200);
        if (!Number.isInteger(page.first) || page.first < 1 || page.first >= cursor) {
          throw new Error("History cursor did not advance.");
        }
        cursor = page.first;
        collected = [...(page.events || []), ...collected];
      } while (cursor > 1 && !collected.some((f) => isShownFrame(f)));
      onOlder(collected);
      setBefore(cursor);
      requestAnimationFrame(() => {
        if (el) {
          el.scrollTop += el.scrollHeight - prevHeight;
        }
      });
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingOlder(false);
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-6 sm:px-6"
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {/* History loader */}
          <div className="flex items-center justify-center pb-2">
            {historyError ? (
              <div className="flex items-center gap-2 text-xs text-destructive">
                <span>{historyError}</span>
                <Button variant="outline" size="xs" onClick={() => void loadOlder()}>
                  Retry
                </Button>
              </div>
            ) : loadingOlder ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading older messages…
              </span>
            ) : before !== null && before > 1 ? (
              <Button variant="outline" size="xs" onClick={() => void loadOlder()}>
                Load older messages
              </Button>
            ) : before === 1 ? (
              <span className="text-xs text-muted-foreground">Start of conversation</span>
            ) : null}
          </div>

          {streamError && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>{streamError}</span>
            </div>
          )}

          {rows.length === 0 && !phase && connection === "connected" && (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No messages yet. Send a message below to start the conversation.
            </div>
          )}

          {rows.map((row, idx) => {
            const role = roleOf(row);
            const prev = rows[idx - 1];
            const isLeadAgent = role === "agent" && (!prev || roleOf(prev) !== "agent");
            return (
              <TranscriptRowItem
                key={row.key}
                row={row}
                role={role}
                isLeadAgent={isLeadAgent}
                onJobshopLink={onJobshopLink}
              />
            );
          })}

          {phase && (
            <div className="flex items-center gap-2.5 pt-1 text-xs text-muted-foreground">
              <span className="flex size-6 items-center justify-center rounded-full border border-border bg-card">
                <Loader2 className="size-3.5 animate-spin text-foreground" />
              </span>
              <span className="font-medium text-foreground/80">{turnLabel(phase)}</span>
            </div>
          )}
        </div>
      </div>

      {!atBottom && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            onClick={jumpToBottom}
            className="pointer-events-auto rounded-full border border-border shadow-md"
          >
            <ArrowDown className="size-3.5" />
            Jump to latest
          </Button>
        </div>
      )}
    </div>
  );
}

function TranscriptRowItem({
  row,
  role,
  isLeadAgent,
  onJobshopLink,
}: {
  row: TranscriptRow;
  role: "human" | "agent" | "controller";
  isLeadAgent: boolean;
  onJobshopLink?: (kind: "ticket" | "session", id: string) => void;
}) {
  if (row.pending) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-secondary px-4 py-2.5 text-sm text-secondary-foreground">
          {row.pending.text && (
            <p className="whitespace-pre-wrap break-words">{row.pending.text}</p>
          )}
          {row.pending.attachments.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {row.pending.attachments.map((name) => (
                <Badge key={name} variant="outline" className="text-[11px]">
                  <FileText className="size-3" />
                  {name}
                </Badge>
              ))}
            </div>
          )}
          <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
            <Clock className="size-3" />
            <span>{row.pending.state === "sending" ? "Sending…" : "Queued"}</span>
          </div>
        </div>
      </div>
    );
  }

  if (row.error) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">{row.error}</div>
      </div>
    );
  }

  if (role === "human") {
    const messages = row.messages || [];
    const extra = row.raw_prompt ? rawExtra(row.raw_prompt, row.context) : "";
    return (
      <div className="flex flex-col items-end gap-1.5">
        {row.context && <ContextDisclosure label="Attached context" content={row.context} />}
        {messages.map((msg) => {
          const sender = senderOf(msg.from);
          return (
            <div
              key={msg.id}
              className="max-w-[82%] rounded-2xl rounded-tr-sm bg-secondary px-4 py-2.5 text-sm text-secondary-foreground"
            >
              {sender !== "You" && (
                <div className="mb-1 text-[11px] font-medium text-muted-foreground">{sender}</div>
              )}
              {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
            </div>
          );
        })}
        {extra && messages.length === 0 && (
          <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-secondary px-4 py-2.5 text-sm whitespace-pre-wrap">
            {extra}
          </div>
        )}
      </div>
    );
  }

  if (role === "controller") {
    const body = row.context || row.raw_prompt || row.text || "";
    if (!body) return null;
    return (
      <div className="flex justify-center py-0.5">
        <ContextDisclosure label="Controller prompt" content={body} />
      </div>
    );
  }

  // Agent rows (text, tool, reasoning, image)
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 w-6 shrink-0">
        {isLeadAgent && (
          <div className="flex size-6 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-2xs">
            <Bot className="size-3.5" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        {row.type === "reasoning" && row.text && <ReasoningDisclosure text={row.text} />}

        {row.type === "tool" && row.tool && <ToolCallCard row={row} />}

        {row.type === "text" && row.text && (
          <Markdown content={row.text} onJobshopLink={onJobshopLink} />
        )}

        {row.type === "image" && row.images && row.images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {row.images.map((img, i) => (
              <img
                key={i}
                src={dataURL(img)}
                alt="Agent output"
                className="max-h-96 rounded-lg border border-border"
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ContextDisclosure({ label, content }: { label: string; content: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="w-full max-w-xl">
      <CollapsibleTrigger className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1.5 rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap break-words text-muted-foreground">
        {content}
      </CollapsibleContent>
    </Collapsible>
  );
}

function ReasoningDisclosure({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <Brain className="size-3.5" />
        <span>Thinking</span>
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs whitespace-pre-wrap break-words text-muted-foreground">
        {text}
      </CollapsibleContent>
    </Collapsible>
  );
}

function ToolCallCard({ row }: { row: TranscriptRow }) {
  const tool = row.tool!;
  const [open, setOpen] = useState(false);
  const status = tool.status || "";
  const isCompleted = status === "completed";
  const isFailed = status === "failed" || status === "cancelled";
  const isRunning = !isCompleted && !isFailed;
  const hasDetail = !!(tool.input || tool.output || row.images?.length);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="rounded-lg border border-border bg-card/60 text-xs">
        <CollapsibleTrigger
          disabled={!hasDetail}
          className={cn(
            "flex w-full items-center gap-2 px-3 py-2 text-left transition-colors",
            hasDetail && "cursor-pointer hover:bg-muted/50",
          )}
        >
          {isRunning ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin text-sky-500" />
          ) : isFailed ? (
            <XCircle className="size-3.5 shrink-0 text-destructive" />
          ) : (
            <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
          )}
          <Terminal className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">
            {tool.intent || tool.title || "Tool call"}
          </span>
          {tool.target && (
            <span className="hidden max-w-[180px] truncate font-mono text-[11px] text-muted-foreground sm:inline">
              {tool.target}
            </span>
          )}
          {hasDetail && (
            <ChevronRight
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-90",
              )}
            />
          )}
        </CollapsibleTrigger>
        {hasDetail && (
          <CollapsibleContent className="space-y-2 border-t border-border px-3 py-2.5">
            {tool.input && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Input
                </div>
                <pre className="max-h-48 overflow-auto rounded bg-muted/60 p-2 font-mono text-[11px] whitespace-pre-wrap break-all">
                  {tool.input}
                </pre>
              </div>
            )}
            {tool.output && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Output
                </div>
                <pre className="max-h-64 overflow-auto rounded bg-muted/60 p-2 font-mono text-[11px] whitespace-pre-wrap break-words">
                  {tool.output}
                </pre>
              </div>
            )}
            {row.images && row.images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {row.images.map((img, i) => (
                  <img
                    key={i}
                    src={dataURL(img)}
                    alt="Tool output"
                    className="max-h-64 rounded border border-border"
                  />
                ))}
              </div>
            )}
          </CollapsibleContent>
        )}
      </div>
    </Collapsible>
  );
}

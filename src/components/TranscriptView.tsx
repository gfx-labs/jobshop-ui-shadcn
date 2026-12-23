import {
  AlertCircle,
  ArrowDown,
  Bot,
  Braces,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  GitBranch,
  Info,
  Loader2,
  MessageSquare,
  Terminal,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { InlineText } from "@/components/InlineText";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { deskClient, type ChatSession, type SessionEvent } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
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

export interface ThreadAnchor {
  rootSeq?: number;
  rootMessage?: string;
  preview: string;
}

interface TranscriptViewProps {
  sessionId: string;
  frames: SessionEvent[];
  pending: PendingMessage[];
  phase: TurnPhase | null;
  connection: string;
  streamError?: string;
  currentUser?: string;
  agentName?: string;
  threads?: ChatSession[];
  onOlder: (older: SessionEvent[]) => void;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
  onOpenThread?: (thread: ChatSession) => void;
  onForkThread?: (anchor: ThreadAnchor) => void;
}

export function TranscriptView({
  sessionId,
  frames,
  pending,
  phase,
  connection,
  streamError,
  currentUser,
  agentName = "agent",
  threads = [],
  onOlder,
  onJobshopLink,
  onOpenThread,
  onForkThread,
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
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-1.5">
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
            const isTurnBreak = idx > 0 && (role === "human" || isLeadAgent);
            return (
              <div key={row.key} className={isTurnBreak ? "pt-3" : undefined}>
                <TranscriptRowItem
                  row={row}
                  role={role}
                  isLeadAgent={isLeadAgent}
                  currentUser={currentUser}
                  agentName={agentName}
                  threads={threads}
                  onJobshopLink={onJobshopLink}
                  onOpenThread={onOpenThread}
                  onForkThread={onForkThread}
                />
              </div>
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
  currentUser,
  agentName,
  threads,
  onJobshopLink,
  onOpenThread,
  onForkThread,
}: {
  row: TranscriptRow;
  role: "human" | "agent" | "controller";
  isLeadAgent: boolean;
  currentUser?: string;
  agentName: string;
  threads: ChatSession[];
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
  onOpenThread?: (thread: ChatSession) => void;
  onForkThread?: (anchor: ThreadAnchor) => void;
}) {
  const threadsFor = (seq?: number, msgId?: string) =>
    threads.filter(
      (th) =>
        (msgId && th.root_message === msgId) ||
        (seq && seq > 0 && th.root_seq === seq && (!msgId || !th.root_message)),
    );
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
    const isNote = row.type === "note";
    const alignDebugRight = messages.every((m) => senderOf(m.from, currentUser) === "You");
    return (
      <div className="flex flex-col gap-1.5">
        {messages.map((msg) => {
          const sender = senderOf(msg.from, currentUser);
          const isSelf = sender === "You";
          const anchoredThreads = threadsFor(row.seq, msg.id);
          return (
            <div
              key={msg.id}
              className={cn("group flex flex-col gap-1", isSelf ? "items-end" : "items-start")}
            >
              <div
                className={cn(
                  "max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                  isSelf
                    ? "rounded-tr-sm bg-secondary text-secondary-foreground"
                    : "rounded-tl-sm border border-border bg-card text-card-foreground",
                  isNote && "border border-dashed border-border/80 bg-muted/40",
                )}
              >
                {(!isSelf || isNote || !!msg.origin?.gateway) && (
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <span>{msg.origin?.author || sender}</span>
                    {msg.origin?.gateway && (
                      <Badge
                        variant="secondary"
                        className="h-4 px-1.5 font-mono text-[10px] font-normal"
                        title={`${msg.origin.gateway}:${msg.origin.channel}`}
                      >
                        {msg.origin.gateway}
                      </Badge>
                    )}
                    {isNote && (
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal">
                        note
                      </Badge>
                    )}
                  </div>
                )}
                {msg.text &&
                  (isNote ? (
                    <Markdown content={msg.text} onJobshopLink={onJobshopLink} />
                  ) : (
                    <p className="whitespace-pre-wrap break-words">
                      <InlineText text={msg.text} onJobshopLink={onJobshopLink} />
                    </p>
                  ))}
              </div>
              <ThreadRowBar
                anchored={anchoredThreads}
                onOpenThread={onOpenThread}
                onFork={
                  onForkThread
                    ? () =>
                        onForkThread({
                          rootSeq: row.seq || undefined,
                          rootMessage: msg.id,
                          preview: msg.text || "",
                        })
                    : undefined
                }
                align={isSelf ? "right" : "left"}
              />
            </div>
          );
        })}
        {extra && messages.length === 0 && (
          <div className="flex justify-end">
            <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-secondary px-4 py-2.5 text-sm whitespace-pre-wrap">
              {extra}
            </div>
          </div>
        )}
        {(row.context || (extra && messages.length > 0)) && (
          <div
            className={cn(
              "flex flex-wrap items-start gap-1",
              alignDebugRight ? "justify-end" : "justify-start",
            )}
          >
            {row.context && (
              <DebugIconDisclosure
                icon="context"
                label="Attached context"
                content={row.context}
                align={alignDebugRight ? "right" : "left"}
              />
            )}
            {extra && messages.length > 0 && (
              <DebugIconDisclosure
                icon="prompt"
                label="Raw model prompt"
                content={extra}
                align={alignDebugRight ? "right" : "left"}
              />
            )}
          </div>
        )}
      </div>
    );
  }

  if (role === "controller") {
    const body = row.context || row.raw_prompt || row.text || "";
    if (!body) return null;
    return (
      <div className="flex justify-start pl-9">
        <DebugIconDisclosure icon="context" label="Controller prompt" content={body} align="left" />
      </div>
    );
  }

  // Agent rows (text, tool, reasoning, image)
  const agentThreads = row.type === "text" && row.seq ? threadsFor(row.seq) : [];
  return (
    <div className="group flex items-start gap-3">
      <div className="mt-0.5 w-6 shrink-0">
        {isLeadAgent && (
          <div className="flex size-6 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-2xs">
            <Bot className="size-3.5" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        {isLeadAgent && (
          <div className="text-xs font-semibold tracking-tight text-foreground/85">{agentName}</div>
        )}
        {row.type === "reasoning" && row.text && <ReasoningDisclosure text={row.text} />}

        {row.type === "tool" && row.tool && <ToolCallCard row={row} />}

        {row.type === "text" && row.text && (
          <div className="space-y-1.5">
            <Markdown content={row.text} onJobshopLink={onJobshopLink} />
            <ThreadRowBar
              anchored={agentThreads}
              onOpenThread={onOpenThread}
              onFork={
                onForkThread && row.seq
                  ? () =>
                      onForkThread({
                        rootSeq: row.seq,
                        preview: (row.text || "").slice(0, 140),
                      })
                  : undefined
              }
              align="left"
            />
          </div>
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

function ThreadRowBar({
  anchored,
  onOpenThread,
  onFork,
  align,
}: {
  anchored: ChatSession[];
  onOpenThread?: (thread: ChatSession) => void;
  onFork?: () => void;
  align: "left" | "right";
}) {
  if (anchored.length === 0 && !onFork) return null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5",
        align === "right" ? "justify-end" : "justify-start",
      )}
    >
      {anchored.map((th) => (
        <button
          key={th.id}
          type="button"
          onClick={() => onOpenThread?.(th)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
        >
          <MessageSquare className="size-3 text-muted-foreground" />
          <span className="max-w-[180px] truncate">{th.title || "Thread"}</span>
        </button>
      ))}
      {onFork && (
        <button
          type="button"
          onClick={onFork}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground",
            anchored.length === 0 ? "opacity-0 focus:opacity-100 group-hover:opacity-100" : "",
          )}
          title="Fork a thread from this message"
        >
          <GitBranch className="size-3" />
          Thread
        </button>
      )}
    </div>
  );
}

function DebugIconDisclosure({
  icon,
  label,
  content,
  align,
}: {
  icon: "context" | "prompt";
  label: string;
  content: string;
  align: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className={cn(open && "w-full max-w-2xl")}>
      <div className={cn("flex", align === "right" ? "justify-end" : "justify-start")}>
        <CollapsibleTrigger
          title={label}
          aria-label={label}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-all hover:bg-muted hover:text-foreground",
            open ? "bg-muted/70 text-foreground opacity-100" : "opacity-45 hover:opacity-100",
          )}
        >
          {icon === "prompt" ? (
            <Braces className="size-3 shrink-0" />
          ) : (
            <Info className="size-3 shrink-0" />
          )}
          {open && <span className="font-medium">{label}</span>}
        </CollapsibleTrigger>
      </div>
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
      <CollapsibleTrigger className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] text-muted-foreground/75 transition-colors hover:bg-muted hover:text-foreground">
        <Brain className="size-3" />
        <span>Thought</span>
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
      <div
        className={cn(
          "text-xs transition-colors",
          open
            ? "rounded-lg border border-border bg-card/70"
            : "inline-block max-w-full rounded-full border border-border/70 bg-muted/35",
        )}
      >
        <CollapsibleTrigger
          disabled={!hasDetail}
          className={cn(
            "flex items-center gap-1.5 text-left transition-colors",
            open ? "w-full px-3 py-2" : "max-w-full px-2.5 py-1",
            hasDetail && "cursor-pointer hover:text-foreground",
          )}
        >
          {isRunning ? (
            <Loader2 className="size-3 shrink-0 animate-spin text-sky-500" />
          ) : isFailed ? (
            <XCircle className="size-3 shrink-0 text-destructive" />
          ) : (
            <CheckCircle2 className="size-3 shrink-0 text-emerald-500" />
          )}
          <Terminal className="size-3 shrink-0 text-muted-foreground" />
          <span
            className={cn(
              "min-w-0 truncate font-medium",
              open ? "flex-1 text-foreground" : "text-muted-foreground",
            )}
          >
            {tool.intent || tool.title || "Tool call"}
          </span>
          {tool.target && (
            <span className="hidden max-w-[180px] truncate font-mono text-[11px] text-muted-foreground/80 sm:inline">
              {tool.target}
            </span>
          )}
          {hasDetail && (
            <ChevronRight
              className={cn(
                "size-3 shrink-0 text-muted-foreground/70 transition-transform",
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

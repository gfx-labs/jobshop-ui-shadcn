import {
  ArrowUp,
  AtSign,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Loader2,
  MessageSquareOff,
  Paperclip,
  Square,
  X,
  Zap,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  createAttachment,
  isLargePaste,
  validateAttachments,
  type ComposerAttachment,
} from "@/lib/attachments";
import type { RunResult } from "@/lib/client";
import { runSummary } from "@/lib/runs";
import { cn, formatBytes } from "@/lib/utils";

interface ChatComposerProps {
  text: string;
  onTextChange: (value: string) => void;
  refs: string[];
  onRefsChange: (refs: string[]) => void;
  attachments: ComposerAttachment[];
  onAttachmentsChange: (items: ComposerAttachment[]) => void;
  runs: RunResult[];
  working: boolean;
  sending: boolean;
  disabled?: boolean;
  disabledReason?: string;
  placeholder?: string;
  roomReplyMode?: "always" | "mention" | string;
  noReply?: boolean;
  forceReply?: boolean;
  onNoReplyChange?: (value: boolean) => void;
  onForceReplyChange?: (value: boolean) => void;
  error?: string;
  onError: (msg: string) => void;
  onSend: (opts?: { interrupt?: boolean }) => void;
  onStop?: () => void;
  autoFocus?: boolean;
}

export function ChatComposer({
  text,
  onTextChange,
  refs,
  onRefsChange,
  attachments,
  onAttachmentsChange,
  runs,
  working,
  sending,
  disabled = false,
  disabledReason,
  placeholder = "Message Jobshop… (Enter to send, Shift+Enter for newline)",
  roomReplyMode,
  noReply = false,
  forceReply = false,
  onNoReplyChange,
  onForceReplyChange,
  error,
  onError,
  onSend,
  onStop,
  autoFocus,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteCounter = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [contextFilter, setContextFilter] = useState("");

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  // Auto-grow textarea up to 200px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    try {
      await validateAttachments(attachments, files);
      const next = [...attachments, ...files.map(createAttachment)];
      onAttachmentsChange(next);
      onError("");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  function removeAttachment(id: string) {
    const target = attachments.find((a) => a.id === id);
    if (target?.preview) URL.revokeObjectURL(target.preview);
    onAttachmentsChange(attachments.filter((a) => a.id !== id));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canSubmit) onSend({ interrupt: false });
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length > 0) {
      event.preventDefault();
      void addFiles(files);
      return;
    }
    const pasted = event.clipboardData.getData("text/plain");
    if (pasted && isLargePaste(pasted)) {
      event.preventDefault();
      pasteCounter.current += 1;
      const file = new File([pasted], `paste-${pasteCounter.current}.txt`, { type: "text/plain" });
      void addFiles([file]);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) void addFiles(files);
  }

  const canSubmit = !disabled && !sending && (text.trim().length > 0 || attachments.length > 0);
  const filteredRuns = runs
    .map((r) => runSummary(r))
    .filter((r) => {
      const q = contextFilter.trim().toLowerCase();
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.workflow.toLowerCase().includes(q) ||
        r.project.toLowerCase().includes(q)
      );
    });

  if (disabled && disabledReason) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6">
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-center text-xs text-muted-foreground">
          {disabledReason}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4 pt-2 sm:px-6">
      {error && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => onError("")}
            className="cursor-pointer rounded p-0.5 hover:bg-destructive/10"
            aria-label="Dismiss error"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "rounded-2xl border bg-card shadow-xs transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30",
          dragging && "border-primary bg-accent/40",
        )}
      >
        {(refs.length > 0 || attachments.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-3 pt-2.5 pb-2">
            {refs.map((ref) => (
              <Badge key={ref} variant="info" className="gap-1 pr-1 font-mono text-[11px]">
                <GitBranch className="size-3" />
                {ref}
                <button
                  type="button"
                  onClick={() => onRefsChange(refs.filter((r) => r !== ref))}
                  className="ml-0.5 cursor-pointer rounded hover:bg-black/10 dark:hover:bg-white/10"
                  aria-label={`Remove ${ref}`}
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
            {attachments.map((item) => (
              <div
                key={item.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1 text-xs"
              >
                {item.preview ? (
                  <img
                    src={item.preview}
                    alt={item.file.name}
                    className="size-5 rounded object-cover"
                  />
                ) : (
                  <FileText className="size-3.5 text-muted-foreground" />
                )}
                <span className="max-w-[140px] truncate">{item.file.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {formatBytes(item.file.size)}
                </span>
                <button
                  type="button"
                  onClick={() => removeAttachment(item.id)}
                  className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  aria-label={`Remove ${item.file.name}`}
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          disabled={disabled || sending}
          onChange={(e) => onTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={placeholder}
          className="block max-h-[200px] w-full resize-none bg-transparent px-4 pt-3 pb-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />

        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                e.target.value = "";
                void addFiles(files);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={disabled || sending}
              onClick={() => fileInputRef.current?.click()}
              title="Attach files or images"
              aria-label="Attach files"
            >
              <Paperclip className="size-4 text-muted-foreground" />
            </Button>

            <Popover open={contextOpen} onOpenChange={setContextOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant={refs.length > 0 ? "secondary" : "ghost"}
                  size="icon-sm"
                  disabled={disabled || sending}
                  className="relative"
                  title="Attach run or ticket context"
                  aria-label="Attach run or ticket context"
                >
                  <GitBranch className="size-4 text-muted-foreground" />
                  {refs.length > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex size-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
                      {refs.length}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 p-2">
                <div className="mb-2 flex gap-1.5">
                  <Input
                    value={contextFilter}
                    onChange={(e) => setContextFilter(e.target.value)}
                    placeholder="Filter runs or enter ticket ID…"
                    className="h-8 text-xs"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && contextFilter.trim()) {
                        e.preventDefault();
                        const val = contextFilter.trim();
                        if (!refs.includes(val)) onRefsChange([...refs, val]);
                        setContextFilter("");
                        setContextOpen(false);
                      }
                    }}
                  />
                </div>
                <div className="max-h-56 space-y-0.5 overflow-y-auto">
                  {filteredRuns.length === 0 ? (
                    <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                      {contextFilter.trim()
                        ? `Press Enter to attach "${contextFilter.trim()}"`
                        : "No active runs to attach"}
                    </div>
                  ) : (
                    filteredRuns.slice(0, 20).map((run) => {
                      const selected = refs.includes(run.id);
                      return (
                        <button
                          key={run.id}
                          type="button"
                          onClick={() => {
                            onRefsChange(
                              selected ? refs.filter((r) => r !== run.id) : [...refs, run.id],
                            );
                          }}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent",
                            selected && "bg-accent font-medium",
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-foreground">{run.title}</div>
                            <div className="truncate font-mono text-[10px] text-muted-foreground">
                              {run.id} · {run.project} · {run.workflow}
                            </div>
                          </div>
                          {selected && (
                            <Badge variant="default" className="text-[10px]">
                              Added
                            </Badge>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {roomReplyMode === "mention" && onForceReplyChange && (
              <Button
                type="button"
                variant={forceReply ? "secondary" : "ghost"}
                size="sm"
                disabled={disabled || sending}
                onClick={() => onForceReplyChange(!forceReply)}
                className={cn(
                  "h-7 gap-1 px-2 text-xs",
                  forceReply ? "text-foreground" : "text-muted-foreground",
                )}
                title="Wake the agent even without typing @agent"
              >
                <AtSign className="size-3.5" />
                {forceReply ? "Asking agent" : "Ask agent"}
              </Button>
            )}

            {roomReplyMode === "always" && onNoReplyChange && (
              <Button
                type="button"
                variant={noReply ? "secondary" : "ghost"}
                size="sm"
                disabled={disabled || sending}
                onClick={() => onNoReplyChange(!noReply)}
                className={cn(
                  "h-7 gap-1 px-2 text-xs",
                  noReply ? "text-foreground" : "text-muted-foreground",
                )}
                title="Post a human-only note without waking the agent"
              >
                <MessageSquareOff className="size-3.5" />
                {noReply ? "Note only" : "Note"}
              </Button>
            )}

            {dragging && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <ImageIcon className="size-3.5" /> Drop to attach
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {working && onStop && (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={onStop}
              >
                <Square className="size-3 fill-current" />
                Stop
              </Button>
            )}
            {working && canSubmit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() => onSend({ interrupt: true })}
                title="Interrupt current turn and send now"
              >
                <Zap className="size-3" />
                Interrupt
              </Button>
            )}
            <Button
              type="button"
              size="icon-sm"
              disabled={!canSubmit}
              onClick={() => onSend({ interrupt: false })}
              title="Send message"
              aria-label="Send message"
              className="rounded-lg"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ArrowUp className="size-4" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

import {
  Archive,
  Bell,
  Check,
  Copy,
  Menu,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Workflow,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ChatComposer } from "@/components/ChatComposer";
import { TranscriptView } from "@/components/TranscriptView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useDeskLive } from "@/hooks/useDeskLive";
import { useSessionFrames } from "@/hooks/useSessionFrames";
import { encodeAttachments, revokeAttachments, type ComposerAttachment } from "@/lib/attachments";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import { runSummary } from "@/lib/runs";
import { sessionActivity, turnPhase, type PendingMessage } from "@/lib/session";
import { formatRelativeTime } from "@/lib/utils";

interface ChatWorkspaceProps {
  activeChat: ChatSession | null;
  watchedSessionId: string | null;
  draftRefs: string[];
  onDraftRefsChange: (refs: string[]) => void;
  onSelectChat: (chat: ChatSession) => void;
  onOpenAttentionItem: (item: AttentionItem) => Promise<void>;
  onOpenAttentionQueue: () => void;
  onOpenWork: () => void;
  onInspectTicket: (id: string) => void;
  onWatchSession: (id: string) => void;
  onOpenMobileSidebar: () => void;
}

export function ChatWorkspace({
  activeChat,
  watchedSessionId,
  draftRefs,
  onDraftRefsChange,
  onSelectChat,
  onOpenAttentionItem,
  onOpenAttentionQueue,
  onOpenWork,
  onInspectTicket,
  onWatchSession,
  onOpenMobileSidebar,
}: ChatWorkspaceProps) {
  const { writable, chatPool, attention, runs, refresh } = useDeskLive();

  const sessionId = activeChat?.id ?? watchedSessionId;
  const { frames, connection, error: streamError, prepend } = useSessionFrames(sessionId);

  const [text, setText] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [copiedId, setCopiedId] = useState(false);

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [managing, setManaging] = useState(false);

  // Reset composer transient state when switching sessions.
  useEffect(() => {
    setPending([]);
    setError("");
    setSending(false);
    setCopiedId(false);
  }, [sessionId]);

  // Revoke object URLs on unmount.
  useEffect(() => {
    return () => revokeAttachments(attachments);
  }, [attachments]);

  const activity = sessionId ? sessionActivity(frames, activeChat?.state || "idle") : "idle";
  const isWorking = activity === "working";
  const phase = sessionId ? turnPhase(frames, activeChat?.state === "working") : null;
  const isArchived = activeChat?.state === "archived";
  const isReadOnlyWatch = !activeChat && !!watchedSessionId;

  async function handleCopyId() {
    if (!sessionId) return;
    try {
      await navigator.clipboard.writeText(sessionId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleSend(opts: { interrupt?: boolean } = {}) {
    const trimmed = text.trim();
    if (!trimmed && attachments.length === 0) return;
    if (!writable || sending) return;

    setSending(true);
    setError("");
    const currentAttachments = attachments;
    const currentRefs = draftRefs;

    try {
      const encoded =
        currentAttachments.length > 0 ? await encodeAttachments(currentAttachments) : undefined;

      // Starting a brand-new named chat from the welcome screen
      if (!activeChat && !watchedSessionId) {
        const info = await deskClient.manageChat({
          action: "new",
          name: newChatName.trim() || undefined,
          text: trimmed,
          refs: currentRefs.length > 0 ? currentRefs : undefined,
          attachments: encoded,
        });
        const fields = info.ticket?.fields as { key?: string; named?: boolean } | undefined;
        const created: ChatSession = {
          id: info.id,
          key: fields?.key || `desk:${info.id}`,
          title: info.display_name || info.ticket?.title || newChatName.trim() || info.id,
          alive: info.alive,
          state: info.busy ? "working" : "idle",
          named: fields?.named ?? true,
          updated: info.ticket?.updated_at || new Date().toISOString(),
        };
        revokeAttachments(currentAttachments);
        setAttachments([]);
        setText("");
        setNewChatName("");
        onDraftRefsChange([]);
        onSelectChat(created);
        void refresh();
        return;
      }

      // Sending to an existing chat or rw-attachable session
      const tempId = `pending-${crypto.randomUUID()}`;
      setPending((prev) => [
        ...prev,
        {
          id: tempId,
          text: trimmed,
          attachments: currentAttachments.map((a) => a.file.name),
          state: "sending",
        },
      ]);
      setText("");
      setAttachments([]);
      onDraftRefsChange([]);

      const res = await deskClient.sendChat({
        session: sessionId || undefined,
        key: activeChat?.key || undefined,
        text: trimmed,
        interrupt: opts.interrupt,
        refs: currentRefs.length > 0 ? currentRefs : undefined,
        attachments: encoded,
      });

      revokeAttachments(currentAttachments);
      setPending((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, id: res.message?.id || tempId, state: "sending" } : m,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPending((prev) => prev.filter((m) => m.state !== "sending"));
      setText(trimmed);
      setAttachments(currentAttachments);
      onDraftRefsChange(currentRefs);
    } finally {
      setSending(false);
    }
  }

  async function handleStop() {
    if (!sessionId || !writable) return;
    try {
      await deskClient.cancelChat(sessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRename() {
    if (!activeChat || !renameValue.trim()) return;
    setManaging(true);
    try {
      await deskClient.manageChat({
        action: "rename",
        id: activeChat.id,
        name: renameValue.trim(),
      });
      setRenameOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setManaging(false);
    }
  }

  async function handleArchive() {
    if (!activeChat) return;
    setManaging(true);
    try {
      await deskClient.manageChat({ action: "archive", id: activeChat.id });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setManaging(false);
    }
  }

  function handleJobshopLink(kind: "ticket" | "session", id: string) {
    if (kind === "session") onWatchSession(id);
    else onInspectTicket(id);
  }

  // Welcome / New Chat Screen
  if (!sessionId) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex h-13 shrink-0 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              onClick={onOpenMobileSidebar}
              aria-label="Open sidebar"
            >
              <Menu className="size-4" />
            </Button>
            <span className="text-sm font-medium">New chat</span>
            {chatPool && (
              <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
                {chatPool}
              </Badge>
            )}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-4 py-8 sm:px-6">
            <div className="space-y-2 text-center">
              <div className="mx-auto flex size-10 items-center justify-center rounded-xl border border-border bg-card shadow-xs">
                <Sparkles className="size-5 text-foreground" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight">What are we working on?</h1>
              <p className="text-sm text-muted-foreground">
                Start a named chat, respond to waiting attention items, or inspect active runs.
              </p>
            </div>

            {attention.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Bell className="size-3.5 text-amber-500" />
                    Needs attention ({attention.length})
                  </span>
                  <Button variant="link" size="xs" onClick={onOpenAttentionQueue}>
                    View all
                  </Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {attention.slice(0, 4).map((item) => (
                    <Card
                      key={`${item.kind}:${item.id || item.title}`}
                      className="cursor-pointer transition-colors hover:bg-accent/50"
                      onClick={() => void onOpenAttentionItem(item)}
                    >
                      <CardHeader className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="warning" className="text-[10px]">
                            {item.kind}
                          </Badge>
                          {item.since && (
                            <span className="text-[11px] text-muted-foreground">
                              {formatRelativeTime(item.since)}
                            </span>
                          )}
                        </div>
                        <CardTitle className="line-clamp-1 text-xs">{item.title}</CardTitle>
                        {item.summary && (
                          <CardDescription className="line-clamp-1 text-[11px]">
                            {item.summary}
                          </CardDescription>
                        )}
                      </CardHeader>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {runs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Workflow className="size-3.5" />
                    Active runs ({runs.length})
                  </span>
                  <Button variant="link" size="xs" onClick={onOpenWork}>
                    Browse work
                  </Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {runs.slice(0, 4).map((runResult) => {
                    const run = runSummary(runResult);
                    return (
                      <Card
                        key={run.id}
                        className="cursor-pointer transition-colors hover:bg-accent/50"
                        onClick={() => onInspectTicket(run.id)}
                      >
                        <CardHeader className="p-3">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {run.project}
                              {run.workflow ? ` · ${run.workflow}` : ""}
                            </Badge>
                            <Badge
                              variant={
                                run.state === "failed"
                                  ? "destructive"
                                  : run.state === "done"
                                    ? "success"
                                    : "info"
                              }
                              className="text-[10px]"
                            >
                              {run.state}
                            </Badge>
                          </div>
                          <CardTitle className="line-clamp-1 text-xs">{run.title}</CardTitle>
                        </CardHeader>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="w-full">
            {writable && (
              <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 sm:px-6">
                <MessageSquarePlus className="size-3.5 text-muted-foreground" />
                <Input
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  placeholder="Optional chat title…"
                  className="h-7 max-w-xs border-none bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
                />
              </div>
            )}
            <ChatComposer
              text={text}
              onTextChange={setText}
              refs={draftRefs}
              onRefsChange={onDraftRefsChange}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              runs={runs}
              working={false}
              sending={sending}
              disabled={!writable}
              disabledReason="Your role is read-only (viewer). Select an existing chat or run to inspect."
              placeholder="Start a new chat with Jobshop…"
              error={error}
              onError={setError}
              onSend={handleSend}
              autoFocus
            />
          </div>
        </div>
      </div>
    );
  }

  // Active Chat or Watched Session View
  const title = activeChat?.title || watchedSessionId || "Session";
  const stateBadgeVariant =
    activity === "working"
      ? "info"
      : isArchived
        ? "outline"
        : activeChat?.state === "suspended"
          ? "warning"
          : "secondary";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            onClick={onOpenMobileSidebar}
            aria-label="Open sidebar"
          >
            <Menu className="size-4" />
          </Button>
          <h2 className="truncate text-sm font-semibold tracking-tight">{title}</h2>
          <Badge variant={stateBadgeVariant} className="gap-1 text-[11px]">
            {activity === "working" && (
              <span className="size-1.5 animate-pulse rounded-full bg-current" />
            )}
            {isReadOnlyWatch ? "session" : activity}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => void handleCopyId()}
            className="hidden font-mono text-[11px] text-muted-foreground sm:inline-flex"
            title="Copy session ID"
          >
            {copiedId ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
            {sessionId}
          </Button>

          {activeChat && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Chat actions"
                  disabled={managing}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onInspectTicket(activeChat.id)}>
                  <Workflow className="size-3.5" />
                  Inspect session ticket
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopyId()}>
                  <Copy className="size-3.5" />
                  Copy session ID
                </DropdownMenuItem>
                {writable && !isArchived && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setRenameValue(activeChat.title || "");
                        setRenameOpen(true);
                      }}
                    >
                      <Pencil className="size-3.5" />
                      Rename chat
                    </DropdownMenuItem>
                    <DropdownMenuItem destructive onSelect={() => void handleArchive()}>
                      <Archive className="size-3.5" />
                      Archive chat
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      <TranscriptView
        sessionId={sessionId}
        frames={frames}
        pending={pending}
        phase={phase}
        connection={connection}
        streamError={streamError}
        onOlder={prepend}
        onJobshopLink={handleJobshopLink}
      />

      <ChatComposer
        text={text}
        onTextChange={setText}
        refs={draftRefs}
        onRefsChange={onDraftRefsChange}
        attachments={attachments}
        onAttachmentsChange={setAttachments}
        runs={runs}
        working={isWorking}
        sending={sending}
        disabled={!writable || isArchived}
        disabledReason={
          !writable
            ? "Your role is read-only (viewer)."
            : isArchived
              ? "This chat is archived. Start a new chat to continue."
              : undefined
        }
        placeholder={isReadOnlyWatch ? "Send to attached session (requires rw attach)…" : undefined}
        error={error}
        onError={setError}
        onSend={handleSend}
        onStop={handleStop}
      />

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogTitle>Rename chat</DialogTitle>
          <DialogDescription>Give this chat a clear display name in the sidebar.</DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRename();
            }}
            className="space-y-3"
          >
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Chat name"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRenameOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!renameValue.trim() || managing}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

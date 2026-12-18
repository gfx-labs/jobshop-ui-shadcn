import {
  Archive,
  AtSign,
  Bell,
  Check,
  ChevronRight,
  Copy,
  FileText,
  GitBranch,
  Hash,
  Link2,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Trash2,
  Workflow,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ChatComposer } from "@/components/ChatComposer";
import { TranscriptView, type ThreadAnchor } from "@/components/TranscriptView";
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
  const { whoami, writable, admin, chatPool, chatPools, chats, attention, runs, refresh } =
    useDeskLive();

  const sessionId = activeChat?.id ?? watchedSessionId;
  const { frames, connection, error: streamError, prepend } = useSessionFrames(sessionId);

  const [text, setText] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [newChatPool, setNewChatPool] = useState("");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [copiedId, setCopiedId] = useState(false);
  const [noReply, setNoReply] = useState(false);
  const [forceReply, setForceReply] = useState(false);

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptValue, setPromptValue] = useState("");
  const [gatewaysOpen, setGatewaysOpen] = useState(false);
  const [bindGateway, setBindGateway] = useState("");
  const [bindChannel, setBindChannel] = useState("");
  const [bindLabel, setBindLabel] = useState("");
  const [bindDirection, setBindDirection] = useState<"bidirectional" | "inbound" | "outbound">(
    "bidirectional",
  );
  const [bindRelayHumans, setBindRelayHumans] = useState(true);
  const [bindError, setBindError] = useState("");
  const [forkAnchor, setForkAnchor] = useState<ThreadAnchor | null>(null);
  const [forkTitle, setForkTitle] = useState("");
  const [forkText, setForkText] = useState("");
  const [managing, setManaging] = useState(false);
  const selectedNewPool = newChatPool || chatPool || chatPools[0] || "";

  const childThreads = useMemo(
    () =>
      activeChat
        ? chats.filter((c) => c.parent_session === activeChat.id && c.state !== "archived")
        : [],
    [chats, activeChat],
  );
  const parentRoom = useMemo(
    () =>
      activeChat?.parent_session
        ? (chats.find((c) => c.id === activeChat.parent_session) ?? null)
        : null,
    [chats, activeChat],
  );

  // Reset composer transient state when switching sessions.
  useEffect(() => {
    setPending([]);
    setError("");
    setSending(false);
    setCopiedId(false);
    setNoReply(false);
    setForceReply(false);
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
          pool: selectedNewPool || undefined,
          text: trimmed,
          refs: currentRefs.length > 0 ? currentRefs : undefined,
          attachments: encoded,
        });
        const fields = info.ticket?.fields as { key?: string; named?: boolean } | undefined;
        const created: ChatSession = {
          id: info.id,
          key: fields?.key || `desk:${info.id}`,
          pool: info.ticket?.pool || selectedNewPool || undefined,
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
        no_reply: activeChat?.room && activeChat.reply_mode !== "mention" ? noReply : undefined,
        reply: activeChat?.room && activeChat.reply_mode === "mention" ? forceReply : undefined,
        refs: currentRefs.length > 0 ? currentRefs : undefined,
        attachments: encoded,
      });

      revokeAttachments(currentAttachments);
      setNoReply(false);
      setForceReply(false);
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

  async function handleBindGateway() {
    if (!activeChat || !bindGateway.trim() || !bindChannel.trim()) return;
    setManaging(true);
    setBindError("");
    try {
      await deskClient.bindRoom({
        session: activeChat.id,
        gateway: bindGateway.trim(),
        channel: bindChannel.trim(),
        label: bindLabel.trim() || undefined,
        direction: bindDirection,
        relay_humans: bindRelayHumans,
      });
      setBindGateway("");
      setBindChannel("");
      setBindLabel("");
      setBindDirection("bidirectional");
      setBindRelayHumans(true);
      await refresh();
    } catch (err) {
      setBindError(err instanceof Error ? err.message : String(err));
    } finally {
      setManaging(false);
    }
  }

  async function handleUnbindGateway(gateway: string, channel: string) {
    if (!activeChat) return;
    setManaging(true);
    setBindError("");
    try {
      await deskClient.unbindRoom({ gateway, channel, session: activeChat.id });
      await refresh();
    } catch (err) {
      setBindError(err instanceof Error ? err.message : String(err));
    } finally {
      setManaging(false);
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

  async function handleToggleReplyMode() {
    if (!activeChat?.room || !writable) return;
    const next = activeChat.reply_mode === "mention" ? "always" : "mention";
    setManaging(true);
    try {
      await deskClient.manageChat({ action: "mode", id: activeChat.id, reply_mode: next });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setManaging(false);
    }
  }

  async function handleCreateThread() {
    if (!activeChat || !forkAnchor || !forkText.trim()) return;
    setManaging(true);
    setError("");
    try {
      const info = await deskClient.manageChat({
        action: "thread",
        parent_session: activeChat.id,
        root_seq: forkAnchor.rootSeq,
        root_message: forkAnchor.rootMessage,
        name: forkTitle.trim() || undefined,
        text: forkText.trim(),
      });
      const fields = info.ticket?.fields as
        | { key?: string; parent_session?: string; root_seq?: number; root_message?: string }
        | undefined;
      const created: ChatSession = {
        id: info.id,
        key: fields?.key || `thread:${activeChat.id}`,
        pool: info.ticket?.pool || activeChat.pool,
        title: info.display_name || forkTitle.trim() || forkText.trim().slice(0, 60),
        alive: info.alive,
        state: info.busy ? "working" : "idle",
        parent_session: fields?.parent_session || activeChat.id,
        root_seq: fields?.root_seq ?? forkAnchor.rootSeq,
        root_message: fields?.root_message ?? forkAnchor.rootMessage,
        updated: info.ticket?.updated_at || new Date().toISOString(),
      };
      setForkAnchor(null);
      setForkTitle("");
      setForkText("");
      onSelectChat(created);
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setManaging(false);
    }
  }

  async function handleSaveRoomPrompt() {
    if (!activeChat?.room) return;
    setManaging(true);
    try {
      await deskClient.manageChat({
        action: "prompt",
        id: activeChat.id,
        prompt: promptValue.trim(),
      });
      setPromptOpen(false);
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
            {chatPools.length > 1 ? (
              <select
                aria-label="Chat pool"
                value={selectedNewPool}
                onChange={(e) => setNewChatPool(e.target.value)}
                className="h-6 rounded-md border border-border bg-transparent px-2 font-mono text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {chatPools.map((pool) => (
                  <option key={pool} value={pool}>
                    {pool}
                  </option>
                ))}
              </select>
            ) : selectedNewPool ? (
              <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
                {selectedNewPool}
              </Badge>
            ) : null}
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
          {parentRoom && (
            <>
              <button
                type="button"
                onClick={() => onSelectChat(parentRoom)}
                className="inline-flex cursor-pointer items-center gap-1 truncate rounded px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Hash className="size-3 shrink-0" />
                <span className="max-w-[140px] truncate">{parentRoom.title || parentRoom.id}</span>
              </button>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
            </>
          )}
          {activeChat?.room && <Hash className="size-4 shrink-0 text-muted-foreground" />}
          {activeChat?.parent_session && (
            <GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <h2 className="truncate text-sm font-semibold tracking-tight">{title}</h2>
          {activeChat?.pool && (
            <Badge
              variant="outline"
              className="hidden font-mono text-[10px] text-muted-foreground sm:inline-flex"
            >
              {activeChat.pool}
            </Badge>
          )}
          <Badge variant={stateBadgeVariant} className="gap-1 text-[11px]">
            {activity === "working" && (
              <span className="size-1.5 animate-pulse rounded-full bg-current" />
            )}
            {isReadOnlyWatch ? "session" : activity}
          </Badge>
          {activeChat?.room && (
            <>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={!admin || managing}
                onClick={() => void handleToggleReplyMode()}
                className="hidden h-5.5 gap-1 px-2 text-[11px] sm:inline-flex"
                title={
                  admin
                    ? "Toggle room agent reply mode (Always vs @Mention only)"
                    : "Room reply mode (admin only)"
                }
              >
                {activeChat.reply_mode === "mention" ? (
                  <>
                    <AtSign className="size-3" />
                    Mention only
                  </>
                ) : (
                  <>
                    <MessageSquare className="size-3" />
                    Always reply
                  </>
                )}
              </Button>
              {admin && (
                <Button
                  type="button"
                  variant={activeChat.prompt ? "secondary" : "outline"}
                  size="xs"
                  disabled={managing}
                  onClick={() => {
                    setPromptValue(activeChat.prompt || "");
                    setPromptOpen(true);
                  }}
                  className="hidden h-5.5 gap-1 px-2 text-[11px] sm:inline-flex"
                  title={activeChat.prompt ? "Edit room prompt" : "Set room-specific prompt"}
                >
                  <FileText className="size-3" />
                  {activeChat.prompt ? "Prompt *" : "Prompt"}
                </Button>
              )}
              <Button
                type="button"
                variant={activeChat.bindings?.length ? "secondary" : "outline"}
                size="xs"
                onClick={() => {
                  setBindError("");
                  setGatewaysOpen(true);
                }}
                className="hidden h-5.5 gap-1 px-2 text-[11px] sm:inline-flex"
                title="Manage connected external gateways for this room"
              >
                <Link2 className="size-3" />
                {activeChat.bindings?.length
                  ? `${activeChat.bindings.length} ${activeChat.bindings.length === 1 ? "gateway" : "gateways"}`
                  : "Gateways"}
              </Button>
            </>
          )}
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
                {(activeChat.room ? admin : writable) && !isArchived && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setRenameValue(activeChat.title || "");
                        setRenameOpen(true);
                      }}
                    >
                      <Pencil className="size-3.5" />
                      {activeChat.room ? "Rename room" : "Rename chat"}
                    </DropdownMenuItem>
                    <DropdownMenuItem destructive onSelect={() => void handleArchive()}>
                      <Archive className="size-3.5" />
                      {activeChat.room ? "Archive room" : "Archive chat"}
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
        currentUser={whoami?.user}
        threads={childThreads}
        onOlder={prepend}
        onJobshopLink={handleJobshopLink}
        onOpenThread={onSelectChat}
        onForkThread={
          activeChat && writable && !isArchived
            ? (anchor) => {
                setForkAnchor(anchor);
                setForkTitle("");
                setForkText("");
              }
            : undefined
        }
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
        placeholder={
          isReadOnlyWatch
            ? "Send to attached session (requires rw attach)…"
            : activeChat?.room && activeChat.reply_mode === "mention"
              ? forceReply
                ? "Message room (will wake agent)…"
                : "Message room… (mention @agent or enable Ask agent to wake)"
              : activeChat?.room && noReply
                ? "Post a human-only note to this room…"
                : undefined
        }
        roomReplyMode={activeChat?.room ? activeChat.reply_mode || "always" : undefined}
        noReply={noReply}
        forceReply={forceReply}
        onNoReplyChange={setNoReply}
        onForceReplyChange={setForceReply}
        error={error}
        onError={setError}
        onSend={handleSend}
        onStop={handleStop}
      />

      <Dialog open={!!forkAnchor} onOpenChange={(open) => !open && setForkAnchor(null)}>
        <DialogContent>
          <DialogTitle>Start thread</DialogTitle>
          <DialogDescription>
            Fork an independent thread anchored to this message. Recent room context is seeded
            automatically.
          </DialogDescription>
          {forkAnchor?.preview && (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground line-clamp-3">
              {forkAnchor.preview}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateThread();
            }}
            className="space-y-3"
          >
            <Input
              value={forkTitle}
              onChange={(e) => setForkTitle(e.target.value)}
              placeholder="Thread title (optional)"
            />
            <Input
              value={forkText}
              onChange={(e) => setForkText(e.target.value)}
              placeholder="First message in this thread…"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForkAnchor(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={managing || !forkText.trim()}>
                Start thread
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={gatewaysOpen} onOpenChange={setGatewaysOpen}>
        <DialogContent>
          <DialogTitle>Connected gateways</DialogTitle>
          <DialogDescription>
            Bind this room to one or more external gateway channels (Discord, Slack, Teams, Matrix).
            Bindings are stored in the database and enforce loop prevention and relay rules
            server-side.
          </DialogDescription>
          <div className="space-y-2">
            {activeChat?.bindings?.length ? (
              activeChat.bindings.map((b) => (
                <div
                  key={`${b.gateway}:${b.channel}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-medium">
                        {b.gateway}:{b.channel}
                      </span>
                      {b.label && <span className="text-muted-foreground">({b.label})</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                        {b.direction}
                      </Badge>
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                        {b.relay_humans ? "relay humans" : "agent + notes only"}
                      </Badge>
                      {b.source === "config" && (
                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                          config
                        </Badge>
                      )}
                    </div>
                  </div>
                  {admin && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={managing}
                      aria-label={`Unbind ${b.gateway}:${b.channel}`}
                      onClick={() => void handleUnbindGateway(b.gateway, b.channel)}
                    >
                      <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                    </Button>
                  )}
                </div>
              ))
            ) : (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                No external gateways connected to this room yet.
              </p>
            )}
          </div>
          {admin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleBindGateway();
              }}
              className="space-y-2.5 border-t border-border pt-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={bindGateway}
                  onChange={(e) => setBindGateway(e.target.value)}
                  placeholder="Gateway (e.g. discord, slack)"
                  className="h-8 text-xs"
                />
                <Input
                  value={bindChannel}
                  onChange={(e) => setBindChannel(e.target.value)}
                  placeholder="Channel ID (e.g. C01234)"
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={bindLabel}
                  onChange={(e) => setBindLabel(e.target.value)}
                  placeholder="Label (optional, e.g. #ops)"
                  className="h-8 text-xs"
                />
                <select
                  aria-label="Binding direction"
                  value={bindDirection}
                  onChange={(e) =>
                    setBindDirection(e.target.value as "bidirectional" | "inbound" | "outbound")
                  }
                  className="h-8 rounded-md border border-input bg-transparent px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="bidirectional">Bidirectional</option>
                  <option value="inbound">Inbound only</option>
                  <option value="outbound">Outbound only</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={bindRelayHumans}
                  onChange={(e) => setBindRelayHumans(e.target.checked)}
                />
                Relay human messages from other gateways &amp; Desk
              </label>
              {bindError && <p className="text-xs text-destructive">{bindError}</p>}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setGatewaysOpen(false)}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={managing || !bindGateway.trim() || !bindChannel.trim()}
                >
                  Add binding
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={promptOpen} onOpenChange={setPromptOpen}>
        <DialogContent>
          <DialogTitle>Room prompt</DialogTitle>
          <DialogDescription>
            Instructions injected alongside the pool prompt for this room and any forked threads.
            Leave blank to clear.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveRoomPrompt();
            }}
            className="space-y-3"
          >
            <textarea
              rows={5}
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              placeholder="Room-specific instructions…"
              className="flex min-h-[120px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPromptOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={managing}>
                Save prompt
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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

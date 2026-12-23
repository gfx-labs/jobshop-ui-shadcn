import {
  Archive,
  AtSign,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  GitBranch,
  Hash,
  Link2,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Radio,
  SlidersHorizontal,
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDeskLive } from "@/hooks/useDeskLive";
import { useSessionFrames } from "@/hooks/useSessionFrames";
import { encodeAttachments, revokeAttachments, type ComposerAttachment } from "@/lib/attachments";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { runSummary } from "@/lib/runs";
import { sessionActivity, turnPhase, type PendingMessage } from "@/lib/session";
import { cn, formatRelativeTime } from "@/lib/utils";

interface ChatWorkspaceProps {
  activeChat: ChatSession | null;
  watchedSessionId: string | null;
  draftRefs: string[];
  onDraftRefsChange: (refs: string[]) => void;
  onSelectChat: (chat: ChatSession) => void;
  onOpenCreateRoom?: () => void;
  onOpenAttentionItem: (item: AttentionItem) => Promise<void>;
  onOpenAttentionQueue: () => void;
  onOpenWork: () => void;
  onInspectTicket: (id: string) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
  onOpenMobileSidebar: () => void;
}

export function ChatWorkspace({
  activeChat,
  watchedSessionId,
  draftRefs,
  onDraftRefsChange,
  onSelectChat,
  onOpenCreateRoom,
  onOpenAttentionItem,
  onOpenAttentionQueue,
  onOpenWork,
  onInspectTicket,
  onJobshopLink,
  onOpenMobileSidebar,
}: ChatWorkspaceProps) {
  const {
    whoami,
    writable,
    admin,
    chatPool,
    chatPools,
    chats,
    attention,
    runs,
    connection: liveConnection,
    refresh,
  } = useDeskLive();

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
  const { openRooms, threadsByRoom, workingChatsCount } = useMemo(() => {
    const rooms: ChatSession[] = [];
    const byRoom = new Map<string, ChatSession[]>();
    let working = 0;
    for (const c of chats) {
      if (c.state === "archived") continue;
      if (c.state === "working") working++;
      if (c.room) rooms.push(c);
      else if (c.parent_session) {
        const list = byRoom.get(c.parent_session) || [];
        list.push(c);
        byRoom.set(c.parent_session, list);
      }
    }
    const byRecent = (a: ChatSession, b: ChatSession) =>
      (b.updated || "").localeCompare(a.updated || "") ||
      (a.title || "").localeCompare(b.title || "");
    rooms.sort(byRecent);
    for (const list of byRoom.values()) list.sort(byRecent);
    return { openRooms: rooms, threadsByRoom: byRoom, workingChatsCount: working };
  }, [chats]);
  const isEscalationChat = !!(
    activeChat &&
    (activeChat.key.startsWith("escalation:") || activeChat.key.startsWith("attention:"))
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

  async function handleResolve() {
    if (!activeChat) return;
    if (
      !window.confirm(
        `Resolve escalation ${activeChat.title || activeChat.id} and close this chat?`,
      )
    ) {
      return;
    }
    setManaging(true);
    try {
      await deskClient.manageChat({ action: "resolve", id: activeChat.id });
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

  function handleJobshopLink(kind: JobshopLinkKind, id: string) {
    onJobshopLink(kind, id);
  }

  // Room-first Overview & Quick-Chat Hub
  if (!sessionId) {
    const workingRooms = openRooms.filter((r) => r.state === "working").length;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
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
            <h1 className="text-sm font-semibold tracking-tight">Overview</h1>
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  liveConnection === "connected"
                    ? "bg-emerald-500"
                    : liveConnection === "error"
                      ? "bg-destructive"
                      : "animate-pulse bg-amber-500",
                )}
              />
              {liveConnection === "connected" ? "Live" : "Reconnecting"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {admin && onOpenCreateRoom && (
              <Button variant="outline" size="xs" onClick={onOpenCreateRoom} className="gap-1">
                <Plus className="size-3.5" />
                New room
              </Button>
            )}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto">
          <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
            {/* Live Overview Status Cards */}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <button
                type="button"
                onClick={onOpenAttentionQueue}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border bg-card p-3.5 text-left transition-colors hover:bg-accent/50",
                  attention.length > 0 ? "border-amber-500/40" : "border-border",
                )}
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Escalations</span>
                  <Bell className={cn("size-3.5", attention.length > 0 && "text-amber-500")} />
                </div>
                <div
                  className={cn(
                    "font-mono text-2xl font-semibold tracking-tight",
                    attention.length > 0 && "text-amber-600 dark:text-amber-400",
                  )}
                >
                  {attention.length}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {attention.length > 0 ? "Waiting on review" : "All clear"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (openRooms[0]) onSelectChat(openRooms[0]);
                  else if (admin && onOpenCreateRoom) onOpenCreateRoom();
                }}
                className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Rooms</span>
                  <Hash className="size-3.5" />
                </div>
                <div className="font-mono text-2xl font-semibold tracking-tight">
                  {openRooms.length}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {workingRooms > 0
                    ? `${workingRooms} active now`
                    : openRooms.length > 0
                      ? "Jump into latest room"
                      : "Create a room"}
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenWork}
                className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>In flight</span>
                  <Workflow className="size-3.5" />
                </div>
                <div className="font-mono text-2xl font-semibold tracking-tight">{runs.length}</div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {runs.length > 0 ? "Active workflow runs" : "No runs in flight"}
                </div>
              </button>

              <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 text-left">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>System</span>
                  <Radio
                    className={cn(
                      "size-3.5",
                      liveConnection === "connected" ? "text-emerald-500" : "text-amber-500",
                    )}
                  />
                </div>
                <div className="font-mono text-2xl font-semibold tracking-tight">
                  {liveConnection === "connected" ? "OK" : "Sync"}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {workingChatsCount > 0
                    ? `${workingChatsCount} agent${workingChatsCount === 1 ? "" : "s"} working`
                    : "All agents idle"}
                </div>
              </div>
            </div>

            {/* Needs Attention (shown first when active) */}
            {attention.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Bell className="size-3.5 text-amber-500" />
                    Needs attention ({attention.length})
                  </h2>
                  <Button variant="link" size="xs" onClick={onOpenAttentionQueue}>
                    Open queue
                  </Button>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {attention.slice(0, 4).map((item) => (
                    <Card
                      key={`${item.kind}:${item.id || item.title}`}
                      className="cursor-pointer border-amber-500/30 transition-colors hover:bg-accent/50"
                      onClick={() => void onOpenAttentionItem(item)}
                    >
                      <CardHeader className="p-3.5">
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
              </section>
            )}

            {/* Rooms (primary entry point) */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Hash className="size-3.5" />
                  Rooms ({openRooms.length})
                </h2>
                {admin && onOpenCreateRoom && (
                  <Button variant="ghost" size="xs" onClick={onOpenCreateRoom} className="gap-1">
                    <Plus className="size-3" />
                    Create room
                  </Button>
                )}
              </div>
              {openRooms.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
                  <Hash className="size-5 text-muted-foreground/70" />
                  <div className="text-sm font-medium">No chat rooms yet</div>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    Rooms are persistent channels for chatting with your agent pools, forking
                    threads, and connecting external gateways.
                  </p>
                  {admin && onOpenCreateRoom && (
                    <Button variant="outline" size="xs" onClick={onOpenCreateRoom} className="mt-1">
                      <Plus className="size-3.5" />
                      New room
                    </Button>
                  )}
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {openRooms.map((room) => {
                    const threads = threadsByRoom.get(room.id) || [];
                    return (
                      <div
                        key={room.id}
                        className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-ring/50 hover:bg-accent/30"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectChat(room)}
                          className="flex w-full cursor-pointer flex-col gap-1.5 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold tracking-tight">
                              <Hash className="size-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate">{room.title || room.id}</span>
                              {room.state === "working" && (
                                <span
                                  className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500"
                                  title="Working"
                                />
                              )}
                            </span>
                            {room.updated && (
                              <span className="shrink-0 text-[11px] text-muted-foreground">
                                {formatRelativeTime(room.updated)}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            {room.pool && (
                              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                                @{room.pool}
                              </span>
                            )}
                            <span className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px]">
                              {room.reply_mode === "mention" ? "@mention" : "always reply"}
                            </span>
                            {room.bindings && room.bindings.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px]">
                                <Link2 className="size-2.5" />
                                {room.bindings.map((b) => b.gateway).join(", ")}
                              </span>
                            )}
                          </div>
                        </button>
                        {threads.length > 0 && (
                          <div className="flex flex-wrap gap-1 border-t border-border/60 pt-2">
                            {threads.slice(0, 3).map((thread) => (
                              <button
                                key={thread.id}
                                type="button"
                                onClick={() => onSelectChat(thread)}
                                className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              >
                                <GitBranch className="size-2.5 shrink-0" />
                                <span className="truncate">{thread.title || "Thread"}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Active Runs */}
            {runs.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Workflow className="size-3.5" />
                    Active runs ({runs.length})
                  </h2>
                  <Button variant="link" size="xs" onClick={onOpenWork}>
                    Browse work
                  </Button>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {runs.slice(0, 4).map((runResult) => {
                    const run = runSummary(runResult);
                    return (
                      <Card
                        key={run.id}
                        className="cursor-pointer transition-colors hover:bg-accent/50"
                        onClick={() => onInspectTicket(run.id)}
                      >
                        <CardHeader className="p-3.5">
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
              </section>
            )}
          </div>

          <div className="w-full border-t border-border/60 bg-background/80 pt-2">
            {writable && (
              <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 sm:px-6">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <MessageSquarePlus className="size-3.5 shrink-0 text-muted-foreground" />
                  <Input
                    value={newChatName}
                    onChange={(e) => setNewChatName(e.target.value)}
                    placeholder="Start a direct chat (optional title)…"
                    className="h-7 max-w-xs border-none bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
                  />
                </div>
                {chatPools.length > 1 ? (
                  <select
                    aria-label="Chat pool"
                    value={selectedNewPool}
                    onChange={(e) => setNewChatPool(e.target.value)}
                    className="h-6 rounded-md border border-border bg-transparent px-2 font-mono text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {chatPools.map((pool) => (
                      <option key={pool} value={pool}>
                        @{pool}
                      </option>
                    ))}
                  </select>
                ) : selectedNewPool ? (
                  <span className="font-mono text-[11px] text-muted-foreground">
                    @{selectedNewPool}
                  </span>
                ) : null}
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
              disabledReason="Your role is read-only (viewer). Select a room or run to inspect."
              placeholder="Message Jobshop to start a direct chat…"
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

  // Active Chat Room or Watched Session View
  const title = activeChat?.title || watchedSessionId || "Session";
  const showStateBadge =
    isReadOnlyWatch || activity === "working" || isArchived || connection === "reconnecting";
  const stateBadgeVariant =
    activity === "working"
      ? "info"
      : isArchived
        ? "outline"
        : connection === "reconnecting"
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
            <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline-flex">
              @{activeChat.pool}
            </span>
          )}
          {showStateBadge && (
            <Badge variant={stateBadgeVariant} className="gap-1 text-[11px]">
              {activity === "working" && (
                <span className="size-1.5 animate-pulse rounded-full bg-current" />
              )}
              {isReadOnlyWatch
                ? "session"
                : connection === "reconnecting"
                  ? "reconnecting"
                  : isArchived
                    ? "archived"
                    : activity}
            </Badge>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {activeChat?.room && activeChat.bindings && activeChat.bindings.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setBindError("");
                    setGatewaysOpen(true);
                  }}
                  className="h-7 gap-1 px-2 font-mono text-[11px] text-muted-foreground"
                >
                  <Link2 className="size-3.5" />
                  {activeChat.bindings.length}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Connected gateways: {activeChat.bindings.map((b) => b.gateway).join(", ")}
              </TooltipContent>
            </Tooltip>
          )}

          {isEscalationChat && writable && !isArchived && (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={managing}
              onClick={() => void handleResolve()}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              Resolve
            </Button>
          )}

          {activeChat?.room && (
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Room settings"
                      disabled={managing}
                    >
                      <SlidersHorizontal className="size-4 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">Room settings</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  disabled={!admin || managing || isArchived}
                  onSelect={() => void handleToggleReplyMode()}
                  className="justify-between"
                >
                  <span className="flex items-center gap-2">
                    {activeChat.reply_mode === "mention" ? (
                      <AtSign className="size-3.5" />
                    ) : (
                      <MessageSquare className="size-3.5" />
                    )}
                    Reply mode
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {activeChat.reply_mode === "mention" ? "@mention" : "always"}
                  </span>
                </DropdownMenuItem>
                {admin && (
                  <DropdownMenuItem
                    disabled={managing || isArchived}
                    onSelect={() => {
                      setPromptValue(activeChat.prompt || "");
                      setPromptOpen(true);
                    }}
                    className="justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="size-3.5" />
                      Room prompt
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {activeChat.prompt ? "set" : "none"}
                    </span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onSelect={() => {
                    setBindError("");
                    setGatewaysOpen(true);
                  }}
                  className="justify-between"
                >
                  <span className="flex items-center gap-2">
                    <Link2 className="size-3.5" />
                    Gateways
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {activeChat.bindings?.length || 0}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {activeChat && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Chat actions"
                  disabled={managing}
                >
                  <MoreHorizontal className="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  onSelect={() => void handleCopyId()}
                  className="justify-between gap-3"
                >
                  <span className="flex items-center gap-2">
                    {copiedId ? (
                      <Check className="size-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    Copy session ID
                  </span>
                  <span className="max-w-[90px] truncate font-mono text-[10px] text-muted-foreground">
                    {sessionId}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onInspectTicket(activeChat.id)}>
                  <Workflow className="size-3.5" />
                  Inspect session ticket
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    window.open(
                      deskClient.url(`api/session/${encodeURIComponent(activeChat.id)}/journal`),
                      "_blank",
                      "noopener",
                    )
                  }
                >
                  <ExternalLink className="size-3.5" />
                  Open raw journal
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
        agentName={activeChat?.pool || "agent"}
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

import {
  AlertCircle,
  Archive,
  AtSign,
  Bell,
  ChevronRight,
  CornerDownRight,
  Hash,
  LayoutGrid,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Shield,
  Sun,
  Tag,
  Workflow,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDeskLive } from "@/hooks/useDeskLive";
import type { Theme } from "@/hooks/useTheme";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import { cn, formatRelativeTime } from "@/lib/utils";

export type NavView = "chat" | "attention" | "work";

interface SidebarProps {
  view: NavView;
  activeChatId: string | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onSelectView: (view: NavView) => void;
  onNewChat: () => void;
  onSelectChat: (chat: ChatSession) => void;
  onOpenAttentionItem?: (item: AttentionItem) => Promise<void>;
  roomDialogOpen?: boolean;
  onRoomDialogOpenChange?: (open: boolean) => void;
  onOpenCreateRoom?: () => void;
  resolvedTheme: "light" | "dark";
  theme: Theme;
  onToggleTheme: () => void;
  onCloseMobile?: () => void;
}

function isAttentionChat(chat: ChatSession): boolean {
  const key = chat.key || "";
  return (
    key.startsWith("attention:") || key.startsWith("escalation:") || key.startsWith("escalate:")
  );
}

function chatLabel(chat: ChatSession): string {
  return (
    chat.title?.trim() ||
    chat.key?.replace(/^(attention|escalation|escalate|room|thread):/, "") ||
    chat.id.slice(0, 10)
  );
}

export function Sidebar({
  view,
  activeChatId,
  collapsed = false,
  onToggleCollapse,
  onSelectView,
  onNewChat,
  onSelectChat,
  onOpenAttentionItem,
  roomDialogOpen,
  onRoomDialogOpenChange,
  onOpenCreateRoom,
  resolvedTheme,
  onToggleTheme,
  onCloseMobile,
}: SidebarProps) {
  const {
    whoami,
    writable,
    admin,
    projectLimited,
    chatPool,
    chatPools,
    chats,
    attention,
    runs,
    connection,
    refresh,
  } = useDeskLive();
  const [search, setSearch] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ChatSession | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [localRoomOpen, setLocalRoomOpen] = useState(false);
  const roomOpen = roomDialogOpen ?? localRoomOpen;
  const setRoomOpen = (open: boolean) => {
    if (onRoomDialogOpenChange) onRoomDialogOpenChange(open);
    else setLocalRoomOpen(open);
  };
  const openCreateRoom = () => {
    setRoomError("");
    if (onOpenCreateRoom) onOpenCreateRoom();
    else setRoomOpen(true);
  };
  const [roomName, setRoomName] = useState("");
  const [roomPool, setRoomPool] = useState("");
  const [roomMode, setRoomMode] = useState<"always" | "mention">("mention");
  const [roomPrompt, setRoomPrompt] = useState("");
  const [roomError, setRoomError] = useState("");
  const [busy, setBusy] = useState(false);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = (c: ChatSession) =>
      !q ||
      [c.title, c.key, c.id, c.pool].filter(Boolean).some((v) => v!.toLowerCase().includes(q));

    const threadsByParent = new Map<string, ChatSession[]>();
    const openRoomIds = new Set<string>();
    for (const c of chats) {
      if (c.state !== "archived" && c.room) openRoomIds.add(c.id);
    }
    for (const c of chats) {
      if (c.state === "archived" || !c.parent_session) continue;
      const list = threadsByParent.get(c.parent_session) || [];
      list.push(c);
      threadsByParent.set(c.parent_session, list);
    }

    const rooms: ChatSession[] = [];
    const working: ChatSession[] = [];
    const regular: ChatSession[] = [];
    const escalated: ChatSession[] = [];
    const archived: ChatSession[] = [];

    for (const c of chats) {
      if (c.state === "archived") {
        if (matches(c)) archived.push(c);
        continue;
      }
      if (c.room) {
        const childThreads = threadsByParent.get(c.id) || [];
        if (matches(c) || childThreads.some(matches)) rooms.push(c);
        continue;
      }
      // Threads nested under an open room are rendered inside the Rooms section.
      if (c.parent_session && openRoomIds.has(c.parent_session)) {
        continue;
      }
      if (!matches(c)) continue;
      if (c.state === "working") {
        working.push(c);
      } else if (isAttentionChat(c)) {
        escalated.push(c);
      } else {
        regular.push(c);
      }
    }

    return { rooms, threadsByParent, working, regular, escalated, archived, q };
  }, [chats, search]);

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setBusy(true);
    try {
      await deskClient.manageChat({
        action: "rename",
        id: renameTarget.id,
        name: renameValue.trim(),
      });
      setRenameTarget(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomName.trim()) return;
    setBusy(true);
    setRoomError("");
    try {
      const targetPool = (roomPool || chatPool || chatPools[0] || "").trim();
      const info = await deskClient.manageChat({
        action: "room",
        name: roomName.trim(),
        pool: targetPool || undefined,
        reply_mode: roomMode,
        prompt: roomPrompt.trim() || undefined,
      });
      const fields = info.ticket?.fields as
        | { key?: string; reply_mode?: string; prompt?: string; room?: boolean }
        | undefined;
      const created: ChatSession = {
        id: info.id,
        key: fields?.key || `room:${info.id}`,
        pool: info.ticket?.pool || targetPool || chatPool,
        title: info.display_name || roomName.trim(),
        alive: info.alive,
        state: info.busy ? "working" : "suspended",
        named: true,
        room: true,
        reply_mode: fields?.reply_mode || roomMode,
        prompt: fields?.prompt || roomPrompt.trim() || undefined,
        updated: info.ticket?.updated_at || new Date().toISOString(),
      };
      setRoomOpen(false);
      setRoomName("");
      setRoomPool("");
      setRoomPrompt("");
      onSelectChat(created);
      onCloseMobile?.();
      void refresh();
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(chat: ChatSession) {
    setBusy(true);
    try {
      await deskClient.manageChat({ action: "archive", id: chat.id });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const connectionDot =
    connection === "connected"
      ? "bg-emerald-500"
      : connection === "error"
        ? "bg-destructive"
        : "bg-amber-500 animate-pulse";

  const connectionLabel =
    connection === "connected"
      ? "Live stream connected"
      : connection === "error"
        ? "Reconnecting live stream"
        : "Connecting live stream";

  if (collapsed) {
    return (
      <aside className="hidden h-full w-14 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar py-3 md:flex">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">Expand sidebar</TooltipContent>
        </Tooltip>

        <div className="mt-3 flex flex-col items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={view === "chat" && !activeChatId ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={onNewChat}
                aria-label="Overview & rooms"
              >
                <LayoutGrid className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Overview &amp; rooms (⌘K)</TooltipContent>
          </Tooltip>

          {admin && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={openCreateRoom}
                  aria-label="New room"
                >
                  <Hash className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">New room</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={view === "attention" ? "secondary" : "ghost"}
                size="icon-sm"
                className="relative"
                onClick={() => onSelectView("attention")}
                aria-label="Escalations"
              >
                <Bell className="size-4" />
                {attention.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
                    {attention.length > 9 ? "9+" : attention.length}
                  </span>
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Escalations ({attention.length})</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={view === "work" ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={() => onSelectView("work")}
                aria-label="Runs and tickets"
              >
                <Workflow className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Runs &amp; Tickets ({runs.length})</TooltipContent>
          </Tooltip>
        </div>

        <div className="mt-auto flex flex-col items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className={cn("size-2 rounded-full", connectionDot)}
                aria-label={connectionLabel}
              />
            </TooltipTrigger>
            <TooltipContent side="right">{connectionLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onToggleTheme}
                aria-label="Toggle theme"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">
              Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
            </TooltipContent>
          </Tooltip>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* Brand header */}
      <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-sidebar-border px-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
          className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-sidebar-accent"
        >
          <span className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
            J
          </span>
          <span className="text-sm font-semibold tracking-tight">Jobshop</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className={cn("ml-0.5 size-2 rounded-full", connectionDot)} />
            </TooltipTrigger>
            <TooltipContent side="bottom">{connectionLabel}</TooltipContent>
          </Tooltip>
        </button>

        {onToggleCollapse && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden md:inline-flex"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="size-4" />
          </Button>
        )}
      </div>

      {/* Primary workspace navigation */}
      <div className="space-y-2 p-3 pb-2">
        <nav className="grid grid-cols-3 gap-1" aria-label="Workspace views">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile?.();
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
              view === "chat" && !activeChatId
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <LayoutGrid className="size-3.5 shrink-0" />
            <span className="truncate">Home</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView("attention");
              onCloseMobile?.();
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
              view === "attention"
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <Bell className={cn("size-3.5 shrink-0", attention.length > 0 && "text-amber-500")} />
            <span className="truncate">Queue</span>
            {attention.length > 0 && (
              <Badge variant="warning" className="h-4 px-1 text-[10px]">
                {attention.length}
              </Badge>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView("work");
              onCloseMobile?.();
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
              view === "work"
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <Workflow className="size-3.5 shrink-0" />
            <span className="truncate">Work</span>
            {runs.length > 0 && (
              <span className="font-mono text-[10px] text-muted-foreground">{runs.length}</span>
            )}
          </button>
        </nav>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter rooms & chats…"
              className="h-7.5 pl-8 text-xs"
            />
          </div>
          {admin && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="h-7.5 w-7.5 shrink-0"
                  onClick={openCreateRoom}
                  aria-label="New room"
                >
                  <Plus className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">New room</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                className="h-7.5 w-7.5 shrink-0"
                onClick={() => {
                  onNewChat();
                  onCloseMobile?.();
                }}
                aria-label="New chat"
              >
                <MessageSquarePlus className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">New chat (⌘K)</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Scrollable rooms, escalations & chats */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {/* Rooms with nested threads */}
        {(grouped.rooms.length > 0 || admin) && (
          <div className="mb-3">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Rooms{grouped.rooms.length > 0 ? ` · ${grouped.rooms.length}` : ""}
              </span>
              {admin && (
                <button
                  type="button"
                  onClick={openCreateRoom}
                  className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
                  aria-label="Create room"
                  title="Create room"
                >
                  <Plus className="size-3.5" />
                </button>
              )}
            </div>
            {grouped.rooms.length === 0 ? (
              <div className="px-2 py-1.5 text-xs text-muted-foreground/75">
                {search ? "No matching rooms" : "Create a room for multi-user chat"}
              </div>
            ) : (
              <div className="space-y-0.5">
                {grouped.rooms.map((room) => {
                  const threads = grouped.threadsByParent.get(room.id) || [];
                  return (
                    <div key={room.id} className="space-y-0.5">
                      <ChatRow
                        chat={room}
                        active={view === "chat" && activeChatId === room.id}
                        writable={admin}
                        busy={busy}
                        onSelect={() => {
                          onSelectChat(room);
                          onCloseMobile?.();
                        }}
                        onRename={() => {
                          setRenameTarget(room);
                          setRenameValue(chatLabel(room));
                        }}
                        onArchive={() => void handleArchive(room)}
                      />
                      {threads.length > 0 && (
                        <div className="ml-4 space-y-0.5 border-l border-sidebar-border pl-2">
                          {threads.map((thread) => (
                            <ChatRow
                              key={thread.id}
                              chat={thread}
                              isThread
                              active={view === "chat" && activeChatId === thread.id}
                              writable={writable}
                              busy={busy}
                              onSelect={() => {
                                onSelectChat(thread);
                                onCloseMobile?.();
                              }}
                              onRename={() => {
                                setRenameTarget(thread);
                                setRenameValue(chatLabel(thread));
                              }}
                              onArchive={() => void handleArchive(thread)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Live escalations (attention items + open escalation chats) */}
        {(attention.length > 0 || grouped.escalated.length > 0) && (
          <div className="mb-3">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Escalations · {attention.length + grouped.escalated.length}
              </span>
              {attention.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectView("attention");
                    onCloseMobile?.();
                  }}
                  className="text-[10px] font-medium text-muted-foreground hover:text-foreground"
                >
                  All
                </button>
              )}
            </div>
            <div className="space-y-0.5">
              {attention.slice(0, 5).map((item) => (
                <button
                  key={`${item.kind}:${item.id || item.title}`}
                  type="button"
                  onClick={() => {
                    if (onOpenAttentionItem) {
                      void onOpenAttentionItem(item);
                    } else {
                      onSelectView("attention");
                    }
                    onCloseMobile?.();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60"
                  title={item.summary || item.title}
                >
                  <AlertCircle className="size-3.5 shrink-0 text-amber-500" />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {item.ref ? `${item.ref} · ${item.title}` : item.title}
                  </span>
                </button>
              ))}
              {grouped.escalated.map((chat) => (
                <ChatRow
                  key={chat.id}
                  chat={chat}
                  active={view === "chat" && activeChatId === chat.id}
                  writable={writable}
                  busy={busy}
                  onSelect={() => {
                    onSelectChat(chat);
                    onCloseMobile?.();
                  }}
                  onRename={() => {
                    setRenameTarget(chat);
                    setRenameValue(chatLabel(chat));
                  }}
                  onArchive={() => void handleArchive(chat)}
                />
              ))}
            </div>
          </div>
        )}

        {grouped.working.length > 0 && (
          <ChatGroup
            label="Working"
            chats={grouped.working}
            activeChatId={view === "chat" ? activeChatId : null}
            writable={writable}
            busy={busy}
            onSelect={(c) => {
              onSelectChat(c);
              onCloseMobile?.();
            }}
            onRename={(c) => {
              setRenameTarget(c);
              setRenameValue(chatLabel(c));
            }}
            onArchive={handleArchive}
          />
        )}

        <ChatGroup
          label="Direct chats"
          chats={grouped.regular}
          activeChatId={view === "chat" ? activeChatId : null}
          writable={writable}
          busy={busy}
          emptyText={search ? "No matching chats" : "No direct chats yet"}
          onSelect={(c) => {
            onSelectChat(c);
            onCloseMobile?.();
          }}
          onRename={(c) => {
            setRenameTarget(c);
            setRenameValue(chatLabel(c));
          }}
          onArchive={handleArchive}
        />

        {grouped.archived.length > 0 && (
          <Collapsible open={archivedOpen} onOpenChange={setArchivedOpen} className="mt-2">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                <ChevronRight
                  className={cn("size-3 transition-transform", archivedOpen && "rotate-90")}
                />
                Archived ({grouped.archived.length})
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-0.5 space-y-0.5">
                {grouped.archived.map((chat) => (
                  <ChatRow
                    key={chat.id}
                    chat={chat}
                    active={view === "chat" && activeChatId === chat.id}
                    writable={false}
                    busy={busy}
                    onSelect={() => {
                      onSelectChat(chat);
                      onCloseMobile?.();
                    }}
                    onRename={() => {}}
                    onArchive={() => {}}
                  />
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>

      {/* Footer: user identity, role, projects, tags, theme */}
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-medium">{whoami?.user || "local"}</span>
              {whoami?.role && (
                <Badge
                  variant={whoami.role === "viewer" ? "secondary" : "outline"}
                  className="h-4 px-1.5 text-[10px]"
                >
                  {whoami.role}
                </Badge>
              )}
            </div>
            {(projectLimited || (whoami?.tags && whoami.tags.length > 0)) && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {projectLimited && whoami?.projects && (
                  <>
                    <Shield className="size-3 text-muted-foreground" />
                    {whoami.projects.map((p) => (
                      <span
                        key={p}
                        className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground"
                      >
                        {p}
                      </span>
                    ))}
                  </>
                )}
                {whoami?.tags && whoami.tags.length > 0 && (
                  <>
                    <Tag className="size-3 text-muted-foreground" />
                    {whoami.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground"
                      >
                        {t}
                      </span>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onToggleTheme}
                aria-label="Toggle theme"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">
              Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <Dialog open={!!renameTarget} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent>
          <DialogTitle>Rename {renameTarget?.room ? "room" : "chat"}</DialogTitle>
          <DialogDescription>Choose a short display name.</DialogDescription>
          <form onSubmit={handleRenameSubmit} className="mt-2 space-y-4">
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Name"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !renameValue.trim()}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={roomOpen} onOpenChange={setRoomOpen}>
        <DialogContent>
          <DialogTitle>Create room</DialogTitle>
          <DialogDescription>
            Long-running room for multi-human chat and message threads.
          </DialogDescription>
          <form onSubmit={handleCreateRoom} className="mt-2 space-y-3">
            {roomError && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {roomError}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="room-name">
                Room name
              </label>
              <Input
                id="room-name"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="e.g. Retail Ops"
                autoFocus
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="room-pool">
                Chat pool
              </label>
              {chatPools.length > 0 ? (
                <select
                  id="room-pool"
                  value={roomPool || chatPool || chatPools[0]}
                  onChange={(e) => setRoomPool(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 font-mono text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {chatPools.map((pool) => (
                    <option key={pool} value={pool}>
                      {pool}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="room-pool"
                  value={roomPool}
                  onChange={(e) => setRoomPool(e.target.value)}
                  placeholder={chatPool || "operator"}
                  className="font-mono text-xs"
                />
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="room-prompt">
                Room prompt (optional)
              </label>
              <textarea
                id="room-prompt"
                rows={3}
                value={roomPrompt}
                onChange={(e) => setRoomPrompt(e.target.value)}
                placeholder="Instructions injected for this room and its forked threads…"
                className="flex min-h-[72px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">Agent reply mode</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRoomMode("mention")}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                    roomMode === "mention"
                      ? "border-primary bg-accent font-medium"
                      : "border-border hover:bg-accent/50",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <AtSign className="size-3.5" />
                    Mention only
                  </div>
                  <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                    Humans chat freely; wake on @agent
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRoomMode("always")}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                    roomMode === "always"
                      ? "border-primary bg-accent font-medium"
                      : "border-border hover:bg-accent/50",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <MessageSquare className="size-3.5" />
                    Always reply
                  </div>
                  <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                    Every message wakes the agent
                  </div>
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setRoomOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !roomName.trim()}>
                Create room
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

interface ChatGroupProps {
  label: string;
  chats: ChatSession[];
  activeChatId: string | null;
  writable: boolean;
  busy: boolean;
  emptyText?: string;
  onSelect: (chat: ChatSession) => void;
  onRename: (chat: ChatSession) => void;
  onArchive: (chat: ChatSession) => void;
}

function ChatGroup({
  label,
  chats,
  activeChatId,
  writable,
  busy,
  emptyText,
  onSelect,
  onRename,
  onArchive,
}: ChatGroupProps) {
  return (
    <div className="mb-2.5">
      <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      {chats.length === 0 ? (
        emptyText ? (
          <div className="px-2 py-2 text-xs text-muted-foreground/75">{emptyText}</div>
        ) : null
      ) : (
        <div className="space-y-0.5">
          {chats.map((chat) => (
            <ChatRow
              key={chat.id}
              chat={chat}
              active={activeChatId === chat.id}
              writable={writable && chat.state !== "archived"}
              busy={busy}
              onSelect={() => onSelect(chat)}
              onRename={() => onRename(chat)}
              onArchive={() => onArchive(chat)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface ChatRowProps {
  chat: ChatSession;
  isThread?: boolean;
  active: boolean;
  writable: boolean;
  busy: boolean;
  onSelect: () => void;
  onRename: () => void;
  onArchive: () => void;
}

function ChatRow({
  chat,
  isThread = false,
  active,
  writable,
  busy,
  onSelect,
  onRename,
  onArchive,
}: ChatRowProps) {
  const working = chat.state === "working";
  const title = chatLabel(chat);

  return (
    <div
      className={cn(
        "group relative flex items-center rounded-md transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground hover:bg-sidebar-accent/60",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 px-2 text-left",
          isThread ? "py-1" : "py-1.5",
        )}
      >
        <span className="shrink-0 text-muted-foreground">
          {working ? (
            <Loader2 className="size-3.5 animate-spin text-emerald-500" />
          ) : chat.room ? (
            <Hash className="size-3.5" />
          ) : isThread ? (
            <CornerDownRight className="size-3" />
          ) : (
            <MessageSquare className="size-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-1.5">
            <span
              className={cn(
                "truncate leading-tight",
                isThread ? "text-xs font-normal" : "text-[13px] font-medium",
              )}
            >
              {title}
            </span>
            <span className="flex shrink-0 items-center gap-1 group-hover:hidden">
              {chat.room && chat.bindings && chat.bindings.length > 0 && (
                <span className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
                  {chat.bindings.length}gw
                </span>
              )}
              {chat.room && chat.reply_mode === "mention" && (
                <AtSign className="size-3 text-muted-foreground" />
              )}
              {chat.updated && (
                <span className="text-[10px] text-muted-foreground">
                  {formatRelativeTime(chat.updated)}
                </span>
              )}
            </span>
          </span>
        </span>
      </button>

      {writable && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="mr-1 size-6 shrink-0 opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"
              aria-label={`Actions for ${title}`}
              disabled={busy}
            >
              <MoreHorizontal className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onRename}>
              <Pencil className="size-3.5" />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onArchive}>
              <Archive className="size-3.5" />
              Archive
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

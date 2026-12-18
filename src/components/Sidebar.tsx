import {
  Archive,
  Bell,
  ChevronRight,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Search,
  Shield,
  Sun,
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
import { deskClient, type ChatSession } from "@/lib/client";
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
  resolvedTheme: "light" | "dark";
  theme: Theme;
  onToggleTheme: () => void;
  onCloseMobile?: () => void;
}

function isAttentionChat(chat: ChatSession): boolean {
  const key = chat.key || "";
  return key.startsWith("attention:") || key.startsWith("escalate:");
}

function chatLabel(chat: ChatSession): string {
  return (
    chat.title?.trim() || chat.key?.replace(/^(attention|escalate):/, "") || chat.id.slice(0, 10)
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
  resolvedTheme,
  onToggleTheme,
  onCloseMobile,
}: SidebarProps) {
  const { whoami, writable, projectLimited, chats, attention, runs, connection, refresh } =
    useDeskLive();
  const [search, setSearch] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ChatSession | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busy, setBusy] = useState(false);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? chats.filter((c) =>
          [c.title, c.key, c.id].filter(Boolean).some((v) => v!.toLowerCase().includes(q)),
        )
      : chats;

    const working: ChatSession[] = [];
    const regular: ChatSession[] = [];
    const escalated: ChatSession[] = [];
    const archived: ChatSession[] = [];

    for (const c of filtered) {
      if (c.state === "archived") {
        archived.push(c);
        continue;
      }
      if (c.state === "working") {
        working.push(c);
      } else if (isAttentionChat(c)) {
        escalated.push(c);
      } else {
        regular.push(c);
      }
    }

    return { working, regular, escalated, archived };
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
              <Button variant="default" size="icon-sm" onClick={onNewChat} aria-label="New chat">
                <MessageSquarePlus className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">New chat (⌘K)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={view === "attention" ? "secondary" : "ghost"}
                size="icon-sm"
                className="relative"
                onClick={() => onSelectView("attention")}
                aria-label="Attention"
              >
                <Bell className="size-4" />
                {attention.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
                    {attention.length > 9 ? "9+" : attention.length}
                  </span>
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Attention ({attention.length})</TooltipContent>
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

      {/* Primary actions */}
      <div className="space-y-2 p-3 pb-2">
        <Button
          className="w-full justify-between"
          size="sm"
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
        >
          <span className="flex items-center gap-2">
            <MessageSquarePlus className="size-4" />
            New chat
          </span>
          <kbd className="rounded bg-primary-foreground/15 px-1.5 py-0.5 font-mono text-[10px]">
            ⌘K
          </kbd>
        </Button>

        <nav className="grid grid-cols-2 gap-1" aria-label="Workspace views">
          <button
            type="button"
            onClick={() => {
              onSelectView("attention");
              onCloseMobile?.();
            }}
            className={cn(
              "flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              view === "attention"
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <span className="flex items-center gap-1.5">
              <Bell className="size-3.5" />
              Attention
            </span>
            {attention.length > 0 && (
              <Badge variant="warning" className="h-4 px-1.5 text-[10px]">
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
              "flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              view === "work"
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <span className="flex items-center gap-1.5">
              <Workflow className="size-3.5" />
              Work
            </span>
            {runs.length > 0 && (
              <span className="font-mono text-[10px] text-muted-foreground">{runs.length}</span>
            )}
          </button>
        </nav>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter chats…"
            className="h-7.5 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Scrollable chat groups */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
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
          label="Chats"
          chats={grouped.regular}
          activeChatId={view === "chat" ? activeChatId : null}
          writable={writable}
          busy={busy}
          emptyText={search ? "No matching chats" : "No chats yet"}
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

        {grouped.escalated.length > 0 && (
          <ChatGroup
            label="Escalations"
            chats={grouped.escalated}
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

      {/* Footer: user identity, role & scope, theme */}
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
            {projectLimited && whoami?.projects && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Shield className="size-3 text-muted-foreground" />
                {whoami.projects.map((p) => (
                  <span
                    key={p}
                    className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground"
                  >
                    {p}
                  </span>
                ))}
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
          <DialogTitle>Rename chat</DialogTitle>
          <DialogDescription>Choose a short name for this conversation.</DialogDescription>
          <form onSubmit={handleRenameSubmit} className="mt-4 space-y-4">
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Chat name"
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
  active: boolean;
  writable: boolean;
  busy: boolean;
  onSelect: () => void;
  onRename: () => void;
  onArchive: () => void;
}

function ChatRow({ chat, active, writable, busy, onSelect, onRename, onArchive }: ChatRowProps) {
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
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
      >
        <span className="shrink-0 text-muted-foreground">
          {working ? (
            <Loader2 className="size-3.5 animate-spin text-emerald-500" />
          ) : (
            <MessageSquare className="size-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[13px] font-medium leading-tight">{title}</span>
            {chat.updated && (
              <span className="shrink-0 text-[10px] text-muted-foreground group-hover:hidden">
                {formatRelativeTime(chat.updated)}
              </span>
            )}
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

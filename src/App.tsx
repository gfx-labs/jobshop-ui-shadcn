import { useCallback, useEffect, useMemo, useState } from "react";
import { AttentionView } from "@/components/AttentionView";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import { Sidebar, type NavView } from "@/components/Sidebar";
import { TicketSheet } from "@/components/TicketSheet";
import { WorkView } from "@/components/WorkView";
import { Dialog, DialogDescription, DialogTitle, SheetContent } from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DeskLiveProvider, useDeskLive } from "@/hooks/useDeskLive";
import { useTheme } from "@/hooks/useTheme";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";

interface RouteState {
  view: NavView;
  chatId: string | null;
  roomRef: string | null;
  sessionId: string | null;
  ticketId: string | null;
}

function findChatByRef(chats: ChatSession[], ref: string): ChatSession | null {
  const lower = ref.toLowerCase();
  const roomKey = lower.startsWith("room:") ? lower : `room:${lower}`;
  return (
    chats.find((c) => c.id === ref) ??
    chats.find((c) => c.key?.toLowerCase() === lower || c.key?.toLowerCase() === roomKey) ??
    chats.find((c) => c.title?.toLowerCase() === lower) ??
    null
  );
}

function readRouteFromURL(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const rawView = params.get("view");
  const traceRef = rawView === "trace" ? params.get("ref") : null;
  const view: NavView = rawView === "attention" || rawView === "work" ? rawView : "chat";
  return {
    view,
    chatId: params.get("chat") || null,
    roomRef: params.get("room") || null,
    sessionId: params.get("session") || null,
    ticketId: params.get("ticket") || traceRef || null,
  };
}

function writeRouteToURL(next: RouteState) {
  const url = new URL(window.location.href);
  url.searchParams.delete("ref");
  if (next.view === "chat") url.searchParams.delete("view");
  else url.searchParams.set("view", next.view);

  if (next.chatId) url.searchParams.set("chat", next.chatId);
  else url.searchParams.delete("chat");

  if (next.roomRef && !next.chatId) url.searchParams.set("room", next.roomRef);
  else url.searchParams.delete("room");

  if (next.sessionId) url.searchParams.set("session", next.sessionId);
  else url.searchParams.delete("session");

  if (next.ticketId) url.searchParams.set("ticket", next.ticketId);
  else url.searchParams.delete("ticket");

  const target = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (target !== current) {
    window.history.pushState(null, "", target);
  }
}

function DeskShell() {
  const { chats, refresh } = useDeskLive();
  const { theme, resolved, toggle } = useTheme();
  const [route, setRoute] = useState<RouteState>(readRouteFromURL);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [draftRefs, setDraftRefs] = useState<string[]>([]);

  const updateRoute = useCallback((updater: (prev: RouteState) => RouteState) => {
    setRoute((prev) => {
      const next = updater(prev);
      writeRouteToURL(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromURL());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const handleNewChat = useCallback(() => {
    updateRoute((prev) => ({
      ...prev,
      view: "chat",
      chatId: null,
      roomRef: null,
      sessionId: null,
    }));
  }, [updateRoute]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNewChat]);

  const activeChat = useMemo<ChatSession | null>(() => {
    if (route.chatId) {
      return chats.find((c) => c.id === route.chatId) ?? null;
    }
    if (route.roomRef) {
      return findChatByRef(chats, route.roomRef);
    }
    if (route.sessionId) {
      return findChatByRef(chats, route.sessionId);
    }
    return null;
  }, [chats, route.chatId, route.roomRef, route.sessionId]);

  // If the URL references a chat ID that isn't in `chats` yet (e.g. just created),
  // fall back to watching it as a session until the live list includes it.
  const watchedSessionId = activeChat ? null : route.sessionId || route.chatId;

  const handleSelectChat = useCallback(
    (chat: ChatSession) => {
      updateRoute((prev) => ({
        ...prev,
        view: "chat",
        chatId: chat.id,
        roomRef: null,
        sessionId: null,
      }));
    },
    [updateRoute],
  );

  const handleWatchSession = useCallback(
    (sessionId: string) => {
      const existing = findChatByRef(chats, sessionId);
      updateRoute((prev) => ({
        ...prev,
        view: "chat",
        chatId: existing ? existing.id : null,
        roomRef: null,
        sessionId: existing ? null : sessionId,
        ticketId: null,
      }));
    },
    [chats, updateRoute],
  );

  const handleOpenRoom = useCallback(
    (roomRef: string) => {
      const existing = findChatByRef(chats, roomRef);
      updateRoute((prev) => ({
        ...prev,
        view: "chat",
        chatId: existing ? existing.id : null,
        roomRef: existing ? null : roomRef,
        sessionId: null,
        ticketId: null,
      }));
    },
    [chats, updateRoute],
  );

  const handleInspectTicket = useCallback(
    (ticketId: string) => {
      updateRoute((prev) => ({ ...prev, ticketId }));
    },
    [updateRoute],
  );

  const handleJobshopLink = useCallback(
    (kind: JobshopLinkKind, id: string) => {
      if (kind === "room") handleOpenRoom(id);
      else if (kind === "session") handleWatchSession(id);
      else handleInspectTicket(id);
    },
    [handleInspectTicket, handleOpenRoom, handleWatchSession],
  );

  const handleOpenAttentionItem = useCallback(
    async (item: AttentionItem) => {
      const res = await deskClient.openAttentionChat(item);
      await refresh();
      updateRoute((prev) => ({
        ...prev,
        view: "chat",
        chatId: res.session,
        sessionId: null,
      }));
    },
    [refresh, updateRoute],
  );

  const handleAttachRef = useCallback(
    (id: string) => {
      setDraftRefs((prev) => (prev.includes(id) ? prev : [...prev, id]));
      updateRoute((prev) => ({ ...prev, view: "chat", ticketId: null }));
    },
    [updateRoute],
  );

  const handleDiscussInNewChat = useCallback(
    (id: string) => {
      setDraftRefs([id]);
      updateRoute((prev) => ({
        ...prev,
        view: "chat",
        chatId: null,
        sessionId: null,
        ticketId: null,
      }));
    },
    [updateRoute],
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
      {/* Desktop sidebar */}
      <div className="hidden h-full md:flex">
        <Sidebar
          view={route.view}
          activeChatId={route.chatId}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onSelectView={(view) => updateRoute((prev) => ({ ...prev, view }))}
          onNewChat={handleNewChat}
          onSelectChat={handleSelectChat}
          onOpenAttentionItem={handleOpenAttentionItem}
          roomDialogOpen={createRoomOpen}
          onRoomDialogOpenChange={setCreateRoomOpen}
          resolvedTheme={resolved}
          theme={theme}
          onToggleTheme={toggle}
        />
      </div>

      {/* Mobile sidebar drawer */}
      <Dialog open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] p-0">
          <DialogTitle className="sr-only">Navigation</DialogTitle>
          <DialogDescription className="sr-only">Chats and workspace navigation</DialogDescription>
          <Sidebar
            view={route.view}
            activeChatId={route.chatId}
            onSelectView={(view) => updateRoute((prev) => ({ ...prev, view }))}
            onNewChat={handleNewChat}
            onSelectChat={handleSelectChat}
            onOpenAttentionItem={handleOpenAttentionItem}
            onOpenCreateRoom={() => {
              setMobileSidebarOpen(false);
              setCreateRoomOpen(true);
            }}
            resolvedTheme={resolved}
            theme={theme}
            onToggleTheme={toggle}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
        </SheetContent>
      </Dialog>

      {/* Main content area */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {route.view === "chat" && (
          <ChatWorkspace
            activeChat={activeChat}
            watchedSessionId={watchedSessionId}
            draftRefs={draftRefs}
            onDraftRefsChange={setDraftRefs}
            onSelectChat={handleSelectChat}
            onOpenCreateRoom={() => setCreateRoomOpen(true)}
            onOpenAttentionItem={handleOpenAttentionItem}
            onOpenAttentionQueue={() => updateRoute((prev) => ({ ...prev, view: "attention" }))}
            onOpenWork={() => updateRoute((prev) => ({ ...prev, view: "work" }))}
            onInspectTicket={handleInspectTicket}
            onJobshopLink={handleJobshopLink}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />
        )}

        {route.view === "attention" && (
          <AttentionView
            onOpenChat={handleOpenAttentionItem}
            onInspectTicket={handleInspectTicket}
            onJobshopLink={handleJobshopLink}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />
        )}

        {route.view === "work" && (
          <WorkView
            onInspectTicket={handleInspectTicket}
            onJobshopLink={handleJobshopLink}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />
        )}
      </main>

      <TicketSheet
        ticketId={route.ticketId}
        onClose={() => updateRoute((prev) => ({ ...prev, ticketId: null }))}
        onAttachRef={handleAttachRef}
        onDiscussInNewChat={handleDiscussInNewChat}
        onWatchSession={handleWatchSession}
        onInspectTicket={handleInspectTicket}
        onJobshopLink={handleJobshopLink}
      />
    </div>
  );
}

export function App() {
  return (
    <TooltipProvider delayDuration={300}>
      <DeskLiveProvider>
        <DeskShell />
      </DeskLiveProvider>
    </TooltipProvider>
  );
}

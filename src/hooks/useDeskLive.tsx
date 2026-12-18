import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  canWrite,
  deskClient,
  isAdmin,
  isProjectLimited,
  type AttentionItem,
  type AttentionResult,
  type ChatListResponse,
  type ChatSession,
  type DeskWhoami,
  type OverviewResponse,
  type RunResult,
  type StreamState,
} from "@/lib/client";

export interface DeskLiveValue {
  whoami: DeskWhoami | null;
  writable: boolean;
  admin: boolean;
  projectLimited: boolean;
  chatPool: string;
  chatPools: string[];
  chats: ChatSession[];
  attention: AttentionItem[];
  runs: RunResult[];
  runsTruncated: boolean;
  connection: StreamState;
  error: string;
  loading: boolean;
  refresh: () => Promise<void>;
}

const DeskLiveContext = createContext<DeskLiveValue | null>(null);

export function DeskLiveProvider({ children }: { children: ReactNode }) {
  const [whoami, setWhoami] = useState<DeskWhoami | null>(null);
  const [chatPool, setChatPool] = useState("");
  const [chatPools, setChatPools] = useState<string[]>([]);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [attention, setAttention] = useState<AttentionItem[]>([]);
  const [runs, setRuns] = useState<RunResult[]>([]);
  const [runsTruncated, setRunsTruncated] = useState(false);
  const [connection, setConnection] = useState<StreamState>("connecting");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [who, chatRes, attnRes, overviewRes] = await Promise.allSettled([
        deskClient.whoami(),
        deskClient.chats(),
        deskClient.attention(),
        deskClient.overview(),
      ]);
      if (who.status === "fulfilled") {
        setWhoami(who.value);
        if (who.value.chat_pools?.length) setChatPools(who.value.chat_pools);
      }
      if (chatRes.status === "fulfilled") {
        setChatPool(chatRes.value.pool || "");
        if (chatRes.value.pools?.length) {
          setChatPools(chatRes.value.pools);
        } else if (chatRes.value.pool) {
          setChatPools((prev) => (prev.length ? prev : [chatRes.value.pool]));
        }
        setChats(chatRes.value.sessions || []);
      }
      if (attnRes.status === "fulfilled") {
        const val = attnRes.value as AttentionResult | AttentionItem[];
        setAttention(Array.isArray(val) ? val : val?.items || []);
      }
      if (overviewRes.status === "fulfilled") {
        setRuns(overviewRes.value.runs || []);
        setRunsTruncated(!!overviewRes.value.truncated);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    void refresh();

    const close = deskClient.live(
      (ev) => {
        setLoading(false);
        setError("");
        if (ev.kind === "chats") {
          const data = ev.data as ChatListResponse;
          setChatPool(data.pool || "");
          if (data.pools?.length) {
            setChatPools(data.pools);
          } else if (data.pool) {
            setChatPools((prev) => (prev.length ? prev : [data.pool]));
          }
          setChats(data.sessions || []);
        } else if (ev.kind === "attention") {
          const data = ev.data as AttentionResult;
          setAttention(data.items || []);
        } else if (ev.kind === "overview") {
          const data = ev.data as OverviewResponse;
          setRuns(data.runs || []);
          setRunsTruncated(!!data.truncated);
        }
      },
      {
        signal: abort.signal,
        onState: (state, detail) => {
          setConnection(state);
          if (state === "error") {
            setError(detail?.error || "Live stream disconnected");
          } else if (state === "connected") {
            setError("");
          }
        },
      },
    );

    return () => {
      abort.abort();
      close();
    };
  }, [refresh]);

  const value = useMemo<DeskLiveValue>(
    () => ({
      whoami,
      writable: canWrite(whoami),
      admin: isAdmin(whoami),
      projectLimited: isProjectLimited(whoami),
      chatPool,
      chatPools,
      chats,
      attention,
      runs,
      runsTruncated,
      connection,
      error,
      loading,
      refresh,
    }),
    [
      whoami,
      chatPool,
      chatPools,
      chats,
      attention,
      runs,
      runsTruncated,
      connection,
      error,
      loading,
      refresh,
    ],
  );

  return <DeskLiveContext.Provider value={value}>{children}</DeskLiveContext.Provider>;
}

export function useDeskLive(): DeskLiveValue {
  const ctx = useContext(DeskLiveContext);
  if (!ctx) throw new Error("useDeskLive must be used inside DeskLiveProvider");
  return ctx;
}

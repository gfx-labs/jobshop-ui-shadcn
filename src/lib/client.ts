import type {
  AttachmentContent,
  AttentionAnswerParams,
  AttentionChatParams,
  AttentionChatResult,
  AttentionItem,
  AttentionResult,
  ChatManageParams,
  Event,
  GraphResult,
  HolderInfo,
  RunResult,
  SessionCancelResult,
  SessionEvent,
  SessionInfo,
  SessionSendResult,
  ShowResult,
  SystemStatus,
  Ticket,
  TraceNode,
} from "./rpc.d.ts";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = "internal") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface DeskWhoami {
  user?: string;
  role?: "viewer" | "operator" | "admin" | string;
  projects?: string[];
  tags?: string[];
  chat_pools?: string[];
}

export interface ChatSession {
  id: string;
  key: string;
  pool?: string;
  title?: string;
  alive: boolean;
  state: "working" | "idle" | "suspended" | "archived" | string;
  named?: boolean;
  room?: boolean;
  reply_mode?: "always" | "mention" | string;
  prompt?: string;
  parent_session?: string;
  root_seq?: number;
  root_message?: string;
  thread_count?: number;
  updated: string;
}

export interface ChatListResponse {
  pool: string;
  pools?: string[];
  sessions: ChatSession[];
}

export interface OverviewResponse {
  runs: RunResult[];
  truncated: boolean;
}

export interface SessionEventsPage {
  events: SessionEvent[];
  first: number;
}

export interface TicketViewResponse extends ShowResult {
  inspected?: Ticket;
  inspection?: ShowResult;
  graph?: GraphResult;
  run?: RunResult;
  trace?: TraceNode;
  sessions?: Record<string, HolderInfo>;
}

export interface ChatSendBody {
  session?: string;
  key?: string;
  text: string;
  interrupt?: boolean;
  no_reply?: boolean;
  reply?: boolean;
  refs?: string[];
  attachments?: AttachmentContent[];
}

export interface ChatManageBody extends ChatManageParams {
  refs?: string[];
}

export type StreamState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "ended"
  | "error"
  | "closed";

export interface LiveSnapshotEvent {
  kind:
    | "attention"
    | "overview"
    | "system"
    | "chats"
    | "improvements"
    | "embeds"
    | "desk"
    | "scheduler"
    | "trace";
  data: unknown;
}

export interface RpcListResponse {
  methods: string[];
}

export function canWrite(whoami: DeskWhoami | null): boolean {
  if (!whoami?.user) return true; // no proxy user => local full admin
  return whoami.role !== "viewer";
}

export function isProjectLimited(whoami: DeskWhoami | null): boolean {
  return !!whoami?.projects?.length;
}

export function resolveDeskBaseURL(): string {
  if (typeof document !== "undefined" && document.baseURI) {
    return document.baseURI;
  }
  if (typeof window !== "undefined") {
    return window.location.href;
  }
  return "http://127.0.0.1:7480/";
}

export interface DeskClientOptions {
  baseURL?: string;
  fetch?: typeof globalThis.fetch;
  EventSource?: typeof globalThis.EventSource;
}

export function createDeskClient(opts: DeskClientOptions = {}) {
  const baseURL = opts.baseURL || resolveDeskBaseURL();
  const request = opts.fetch || globalThis.fetch.bind(globalThis);
  const Source = opts.EventSource || globalThis.EventSource;

  const base = new URL(baseURL);
  if (base.protocol !== "http:" && base.protocol !== "https:") {
    throw new TypeError("baseURL must use HTTP or HTTPS");
  }
  if (!base.pathname.endsWith("/")) {
    const slash = base.pathname.lastIndexOf("/");
    base.pathname = slash >= 0 ? base.pathname.slice(0, slash + 1) : "/";
  }
  base.search = "";
  base.hash = "";

  const url = (path: string) => {
    const target = new URL(path.replace(/^\/+/, ""), base);
    if (target.origin !== base.origin || !target.pathname.startsWith(base.pathname)) {
      throw new TypeError("path must stay under baseURL");
    }
    return target.href;
  };

  async function json<T>(
    path: string,
    method: "GET" | "POST",
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const response = await request(url(path), {
      method,
      signal,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(method === "POST" ? { "Content-Type": "application/json", "X-Jobshop-Desk": "1" } : {}),
      },
      ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ApiError("Invalid JSON response", response.status, "invalid_response");
    }
    if (!response.ok) {
      const errObj = data as { error?: string; code?: string } | null;
      throw new ApiError(
        errObj?.error || `${response.status} ${response.statusText}`,
        response.status,
        errObj?.code,
      );
    }
    return data as T;
  }

  function stream(
    path: string,
    kinds: string[],
    onEvent: (data: unknown, kind: string) => void,
    streamOpts: {
      signal?: AbortSignal;
      onState?: (state: StreamState, detail?: { error?: string }) => void;
    } = {},
  ): () => void {
    if (!Source) throw new TypeError("EventSource is unavailable");
    if (streamOpts.signal?.aborted) return () => {};
    const onState = streamOpts.onState || (() => {});
    const source = new Source(url(path), { withCredentials: true });
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      source.close();
      streamOpts.signal?.removeEventListener("abort", close);
      onState("closed");
    };
    source.addEventListener("open", () => {
      if (!closed) onState("connected");
    });
    source.addEventListener("error", (event) => {
      if (closed) return;
      const msgEvent = event as MessageEvent;
      if (msgEvent.data) {
        try {
          onState("error", JSON.parse(msgEvent.data));
        } catch {
          onState("error");
        }
      } else {
        onState("reconnecting");
      }
    });
    for (const kind of kinds) {
      source.addEventListener(kind, (event) => {
        if (closed) return;
        const msgEvent = event as MessageEvent;
        let data: unknown;
        try {
          data = JSON.parse(msgEvent.data);
        } catch {
          onState("error", { error: "Invalid event JSON" });
          return;
        }
        onEvent(data, kind);
        if (kind === "end") close();
      });
    }
    streamOpts.signal?.addEventListener("abort", close, { once: true });
    return close;
  }

  return {
    url,
    whoami: (signal?: AbortSignal) => json<DeskWhoami>("api/whoami", "GET", undefined, signal),
    rpcList: (signal?: AbortSignal) => json<RpcListResponse>("api/rpc", "GET", undefined, signal),
    call: <T>(method: string, params?: unknown, signal?: AbortSignal) =>
      json<T>(`api/rpc/${encodeURIComponent(method)}`, "POST", params, signal),
    chats: (signal?: AbortSignal) => json<ChatListResponse>("api/chat", "GET", undefined, signal),
    overview: (signal?: AbortSignal) =>
      json<OverviewResponse>("api/overview", "GET", undefined, signal),
    sendChat: (body: ChatSendBody, signal?: AbortSignal) =>
      json<SessionSendResult>("api/chat/send", "POST", body, signal),
    cancelChat: (session: string, signal?: AbortSignal) =>
      json<SessionCancelResult>("api/chat/cancel", "POST", { session }, signal),
    manageChat: (body: ChatManageBody, signal?: AbortSignal) =>
      json<SessionInfo>("api/chat/manage", "POST", body, signal),
    attention: (signal?: AbortSignal) =>
      json<AttentionResult>("api/attention", "GET", undefined, signal),
    openAttentionChat: (body: AttentionChatParams, signal?: AbortSignal) =>
      json<AttentionChatResult>("api/attention/chat", "POST", body, signal),
    answerAttention: (body: AttentionAnswerParams, signal?: AbortSignal) =>
      json<AttentionChatResult>("api/attention/answer", "POST", body, signal),
    sessionEvents: (id: string, before: number, limit = 200, signal?: AbortSignal) =>
      json<SessionEventsPage>(
        `api/session/${encodeURIComponent(id)}/events?before=${before}&limit=${limit}`,
        "GET",
        undefined,
        signal,
      ),
    traceView: (ref: string, signal?: AbortSignal) =>
      json<TicketViewResponse>(`api/trace/${encodeURIComponent(ref)}`, "GET", undefined, signal),
    live: (
      onEvent: (ev: LiveSnapshotEvent) => void,
      liveOpts: {
        signal?: AbortSignal;
        onState?: (state: StreamState, detail?: { error?: string }) => void;
      } = {},
    ) =>
      stream(
        "api/live",
        ["attention", "overview", "system", "chats", "improvements", "embeds", "desk", "scheduler"],
        (data, kind) => onEvent({ kind: kind as LiveSnapshotEvent["kind"], data }),
        liveOpts,
      ),
    sessionStream: (
      id: string,
      onEvent: (data: unknown, kind: string) => void,
      sessionOpts: {
        tail?: number;
        since?: number;
        signal?: AbortSignal;
        onState?: (state: StreamState, detail?: { error?: string }) => void;
      } = {},
    ) => {
      const query = new URLSearchParams({ tail: String(sessionOpts.tail ?? 200) });
      if (sessionOpts.since) query.set("since", String(sessionOpts.since));
      return stream(
        `api/session/${encodeURIComponent(id)}/stream?${query}`,
        ["session", "end"],
        onEvent,
        sessionOpts,
      );
    },
  };
}

export type DeskClient = ReturnType<typeof createDeskClient>;

export const deskClient = createDeskClient();

export type {
  AttachmentContent,
  AttentionItem,
  AttentionResult,
  Event,
  RunResult,
  SessionEvent,
  SessionInfo,
  SystemStatus,
  Ticket,
  TraceNode,
};

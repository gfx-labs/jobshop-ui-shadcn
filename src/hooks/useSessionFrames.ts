import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { deskClient, type SessionEvent, type StreamState } from "@/lib/client";

export interface SessionFramesState {
  id: string | null;
  frames: SessionEvent[];
  connection: StreamState;
  error: string;
}

const emptyState = (id: string | null): SessionFramesState => ({
  id,
  frames: [],
  connection: id ? "connecting" : "closed",
  error: "",
});

type Action = { id: string | null; update: (prev: SessionFramesState) => SessionFramesState };

function reducer(state: SessionFramesState, action: Action): SessionFramesState {
  const base = state.id === action.id ? state : emptyState(action.id);
  return action.update(base);
}

export function useSessionFrames(id: string | null) {
  const [stored, dispatch] = useReducer(reducer, id, emptyState);
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const cursor = useRef<{ id: string | null; seq: number }>({ id, seq: 0 });
  const seen = useRef(new Set<number>());

  useEffect(() => {
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, []);

  useEffect(() => {
    if (cursor.current.id !== id) {
      cursor.current = { id, seq: 0 };
      seen.current = new Set();
    }
    if (!id) return;
    if (!online) {
      dispatch({
        id,
        update: (s) => (s.connection === "ended" ? s : { ...s, connection: "reconnecting" }),
      });
      return;
    }

    let alive = true;
    let queue: SessionEvent[] = [];
    let rafId = 0;

    const flush = () => {
      rafId = 0;
      if (!alive || queue.length === 0) return;
      const batch = queue;
      queue = [];
      dispatch({ id, update: (s) => ({ ...s, frames: [...s.frames, ...batch] }) });
    };

    const close = deskClient.sessionStream(
      id,
      (payload, kind) => {
        if (!alive) return;
        if (kind === "end") {
          flush();
          dispatch({ id, update: (s) => ({ ...s, connection: "ended" }) });
          return;
        }
        if (kind !== "session") return;
        const frame = payload as SessionEvent;
        if (frame.seq) {
          cursor.current.seq = Math.max(cursor.current.seq, frame.seq);
          if (seen.current.has(frame.seq)) return;
          seen.current.add(frame.seq);
        }
        queue.push(frame);
        if (!rafId) rafId = requestAnimationFrame(flush);
      },
      {
        since: cursor.current.seq,
        onState: (state, detail) => {
          if (!alive) return;
          dispatch({
            id,
            update: (s) =>
              s.connection === "ended"
                ? s
                : {
                    ...s,
                    connection: state,
                    error:
                      state === "error"
                        ? detail?.error || "Unable to stream this session."
                        : s.error,
                  },
          });
        },
      },
    );

    return () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      close();
    };
  }, [id, online]);

  const prepend = useCallback(
    (older: SessionEvent[]) => {
      if (!id || older.length === 0) return;
      for (const f of older) {
        if (f.seq) seen.current.add(f.seq);
      }
      dispatch({
        id,
        update: (s) => {
          const existing = new Set(s.frames.map((f) => f.seq));
          const fresh = older.filter((f) => !f.seq || !existing.has(f.seq));
          return { ...s, frames: [...fresh, ...s.frames] };
        },
      });
    },
    [id],
  );

  const current = stored.id === id ? stored : emptyState(id);
  return { ...current, prepend };
}

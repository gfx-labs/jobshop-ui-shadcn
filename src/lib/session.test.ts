import { describe, expect, it } from "vitest";
import type { SessionEvent } from "./rpc.d.ts";
import { buildTranscriptRows, holderSession, sessionActivity, turnPhase } from "./session";

function ev(partial: Partial<SessionEvent> & Pick<SessionEvent, "type">): SessionEvent {
  return { session: "s1", ...partial };
}

describe("buildTranscriptRows", () => {
  it("coalesces consecutive text and reasoning chunks and preserves keys on prepend", () => {
    const rowKeys = new Map<number, string>();
    const initial: SessionEvent[] = [
      ev({ seq: 10, type: "turn_start", messages: [{ id: "m1", from: "user", text: "hi" }] }),
      ev({ seq: 11, type: "reasoning", text: "think " }),
      ev({ seq: 12, type: "reasoning", text: "more" }),
      ev({ seq: 13, type: "text", text: "Hello " }),
      ev({ seq: 14, type: "text", text: "world" }),
    ];

    const rows = buildTranscriptRows(initial, [], rowKeys);
    expect(rows).toHaveLength(3);
    expect(rows[1].text).toBe("think more");
    expect(rows[2].text).toBe("Hello world");

    const textKey = rows[2].key;
    const withOlder = [ev({ seq: 1, type: "text", text: "older" }), ...initial];
    const rowsAfterPrepend = buildTranscriptRows(withOlder, [], rowKeys);
    expect(rowsAfterPrepend.at(-1)?.key).toBe(textKey);
  });

  it("updates tool calls in place by tool id and hides delivered pending messages", () => {
    const rowKeys = new Map<number, string>();
    const frames: SessionEvent[] = [
      ev({
        seq: 1,
        type: "turn_start",
        messages: [{ id: "m-delivered", from: "user", text: "run" }],
      }),
      ev({ seq: 2, type: "tool", tool: { id: "t1", title: "bash", status: "running" } }),
      ev({
        seq: 3,
        type: "tool",
        tool: { id: "t1", title: "bash", status: "completed", output: "ok" },
      }),
    ];

    const rows = buildTranscriptRows(
      frames,
      [
        { id: "m-delivered", text: "run", attachments: [], state: "sending" },
        { id: "m-pending", text: "next", attachments: [], state: "sending" },
      ],
      rowKeys,
    );

    expect(rows.map((r) => r.type)).toEqual(["turn_start", "tool", "pending"]);
    expect(rows[1].tool?.status).toBe("completed");
    expect(rows[1].tool?.output).toBe("ok");
    expect(rows[2].pending?.id).toBe("m-pending");
  });
});

describe("sessionActivity and turnPhase", () => {
  it("tracks active tool, replying, thinking and idle states", () => {
    expect(sessionActivity([])).toBe("idle");
    expect(turnPhase([ev({ type: "turn_start" })])).toEqual({ kind: "thinking" });
    expect(
      turnPhase([
        ev({ type: "turn_start" }),
        ev({
          type: "tool",
          tool: { id: "t1", title: "Read", intent: "Read config", status: "running" },
        }),
      ]),
    ).toEqual({ kind: "tool", title: "Read config" });
    expect(turnPhase([ev({ type: "turn_start" }), ev({ type: "text", text: "Done" })])).toEqual({
      kind: "replying",
    });
    expect(sessionActivity([ev({ type: "turn_start" }), ev({ type: "turn_end" })])).toBe("idle");
  });

  it("extracts session id from non-system holder strings", () => {
    expect(holderSession("js-sess-123")).toBe("js-sess-123");
    expect(holderSession("controller")).toBe("");
    expect(holderSession("admin")).toBe("");
    expect(holderSession(undefined)).toBe("");
  });
});

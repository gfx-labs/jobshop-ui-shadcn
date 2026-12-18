import { describe, expect, it } from "vitest";
import { isLargePaste, validateAttachments } from "./attachments";
import type { RunResult, Ticket } from "./rpc.d.ts";
import { runSummary, stepLabel } from "./runs";

describe("attachments helpers", () => {
  it("enforces attachment count, non-empty, and UTF-8 rules", async () => {
    const tooMany = Array.from({ length: 9 }, (_, i) => new File(["x"], `f${i}.txt`));
    await expect(validateAttachments([], tooMany)).rejects.toThrow("at most 8 attachments");

    const empty = [new File([], "empty.txt")];
    await expect(validateAttachments([], empty)).rejects.toThrow("Empty files");

    const valid = [new File(["hello world"], "note.txt", { type: "text/plain" })];
    await expect(validateAttachments([], valid)).resolves.toBeUndefined();
  });

  it("detects large pastes by character count or line count", () => {
    expect(isLargePaste("short line")).toBe(false);
    expect(isLargePaste("a".repeat(5000))).toBe(true);
    expect(isLargePaste(Array.from({ length: 120 }, () => "line").join("\n"))).toBe(true);
  });
});

describe("run helpers", () => {
  it("decodes workflow, state, requester and step name from ticket fields/meta", () => {
    const runTicket: Ticket = {
      id: "run-1",
      project: "retail",
      kind: "run",
      title: "Fix login screen",
      status: "open",
      priority: 2,
      fence: 1,
      revision: 1,
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z",
      fields: { workflow: "implement", state: "running" },
      meta: { requester: { user: "eddy" } },
    };
    const stepTicket: Ticket = {
      ...runTicket,
      id: "step-1",
      kind: "step",
      title: "Step title",
      fields: { step: "verify" },
    };
    const result: RunResult = { run: runTicket, steps: [stepTicket] };

    expect(runSummary(result)).toEqual({
      id: "run-1",
      title: "Fix login screen",
      project: "retail",
      workflow: "implement",
      state: "running",
      requestedBy: "eddy",
    });
    expect(stepLabel(stepTicket)).toBe("verify");
  });
});

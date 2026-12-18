import type { RunResult, Ticket } from "./rpc.d.ts";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export interface RunSummary {
  id: string;
  title: string;
  project: string;
  workflow: string;
  state: string;
  requestedBy: string;
}

export function runSummary(result: RunResult): RunSummary {
  const t = result.run;
  const fields = asRecord(t.fields);
  const meta = asRecord(t.meta);
  const requester = asRecord(meta?.requester);
  return {
    id: t.id,
    title: t.title || t.id,
    project: t.project,
    workflow: asString(fields?.workflow),
    state: asString(fields?.state) || t.status,
    requestedBy: asString(requester?.user) || "",
  };
}

export function stepLabel(step: Ticket): string {
  const fields = asRecord(step.fields);
  return asString(fields?.step) || step.title || step.id;
}

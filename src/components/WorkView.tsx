import {
  CheckCircle2,
  Circle,
  Loader2,
  Menu,
  RefreshCw,
  Search,
  User,
  Workflow,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { InlineText } from "@/components/InlineText";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDeskLive } from "@/hooks/useDeskLive";
import { deskClient, type Ticket } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { runSummary, stepLabel } from "@/lib/runs";
import { formatRelativeTime } from "@/lib/utils";

interface WorkViewProps {
  onInspectTicket: (id: string) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
  onOpenMobileSidebar: () => void;
}

export function WorkView({ onInspectTicket, onJobshopLink, onOpenMobileSidebar }: WorkViewProps) {
  const { runs, runsTruncated, refresh } = useDeskLive();
  const [tab, setTab] = useState<"runs" | "tickets">("runs");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"open" | "in_progress" | "closed">("open");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [ticketError, setTicketError] = useState("");

  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    setTicketError("");
    try {
      const list = await deskClient.call<Ticket[]>("ticket.list", {
        status: statusFilter,
        limit: 100,
      });
      setTickets(list || []);
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingTickets(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (tab === "tickets") {
      void loadTickets();
    }
  }, [tab, loadTickets]);

  const filteredRuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mapped = runs.map((result) => ({ result, info: runSummary(result) }));
    if (!q) return mapped;
    return mapped.filter(({ info }) =>
      [info.id, info.title, info.project, info.workflow, info.state, info.requestedBy]
        .filter(Boolean)
        .some((v) => v.toLowerCase().includes(q)),
    );
  }, [runs, query]);

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter((t) =>
      [t.id, t.title, t.project, t.kind, t.pool, t.holder, t.resolution]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
    );
  }, [tickets, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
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
          <Workflow className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold tracking-tight">Work</h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-48 sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter runs or tickets…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => (tab === "runs" ? void refresh() : void loadTickets())}
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto w-full max-w-4xl">
          <Tabs value={tab} onValueChange={(v) => setTab(v as "runs" | "tickets")}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <TabsList className="w-56">
                <TabsTrigger value="runs">Runs ({runs.length})</TabsTrigger>
                <TabsTrigger value="tickets">Tickets</TabsTrigger>
              </TabsList>

              {tab === "tickets" && (
                <div className="flex items-center gap-1">
                  {(["open", "in_progress", "closed"] as const).map((st) => (
                    <Button
                      key={st}
                      size="xs"
                      variant={statusFilter === st ? "default" : "outline"}
                      onClick={() => setStatusFilter(st)}
                    >
                      {st.replace("_", " ")}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            <TabsContent value="runs" className="space-y-2.5">
              {runsTruncated && (
                <p className="text-xs text-muted-foreground">Showing the first 100 active runs.</p>
              )}
              {filteredRuns.length === 0 ? (
                <div className="py-16 text-center text-sm text-muted-foreground">
                  {query ? "No active runs match that filter." : "No active runs."}
                </div>
              ) : (
                filteredRuns.map(({ result, info }) => (
                  <Card
                    key={info.id}
                    className="cursor-pointer transition-colors hover:bg-accent/40"
                    onClick={() => onInspectTicket(info.id)}
                  >
                    <CardHeader className="pb-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {info.project}
                          </Badge>
                          {info.workflow && (
                            <Badge variant="secondary" className="text-[10px]">
                              {info.workflow}
                            </Badge>
                          )}
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {info.id}
                          </span>
                          {info.requestedBy && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <User className="size-3" />
                              {info.requestedBy}
                            </span>
                          )}
                        </div>
                        <Badge
                          variant={
                            info.state === "failed"
                              ? "destructive"
                              : info.state === "done"
                                ? "success"
                                : "info"
                          }
                        >
                          {info.state}
                        </Badge>
                      </div>
                      <CardTitle className="text-sm">
                        <InlineText text={info.title} onJobshopLink={onJobshopLink} />
                      </CardTitle>
                    </CardHeader>
                    {result.steps && result.steps.length > 0 && (
                      <CardContent className="pt-0">
                        <div className="flex flex-wrap gap-1.5">
                          {result.steps.map((step) => {
                            const done = step.status === "closed" && step.resolution !== "failed";
                            const failed = step.status === "closed" && step.resolution === "failed";
                            const running = step.status === "in_progress";
                            return (
                              <span
                                key={step.id}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px]"
                              >
                                {running ? (
                                  <Loader2 className="size-3 animate-spin text-sky-500" />
                                ) : failed ? (
                                  <XCircle className="size-3 text-destructive" />
                                ) : done ? (
                                  <CheckCircle2 className="size-3 text-emerald-500" />
                                ) : (
                                  <Circle className="size-3 text-muted-foreground" />
                                )}
                                <span>{stepLabel(step)}</span>
                              </span>
                            );
                          })}
                        </div>
                      </CardContent>
                    )}
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="tickets" className="space-y-2">
              {ticketError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {ticketError}
                </div>
              )}
              {loadingTickets ? (
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Loading tickets…
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="py-16 text-center text-sm text-muted-foreground">
                  No tickets found.
                </div>
              ) : (
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {filteredTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onInspectTicket(t.id)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-foreground">
                          <InlineText text={t.title} onJobshopLink={onJobshopLink} />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                          <span>{t.id}</span>
                          <span>{t.project}</span>
                          <span>{t.kind}</span>
                          {t.pool && <span>pool:{t.pool}</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {t.resolution && <Badge variant="outline">{t.resolution}</Badge>}
                        <span className="text-xs text-muted-foreground">
                          {formatRelativeTime(t.updated_at)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

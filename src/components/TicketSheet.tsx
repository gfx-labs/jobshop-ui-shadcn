import {
  AlertCircle,
  ExternalLink,
  GitBranch,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Terminal,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle, SheetContent } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/card";
import { useDeskLive } from "@/hooks/useDeskLive";
import { deskClient, type TicketViewResponse } from "@/lib/client";
import { runSummary, stepLabel } from "@/lib/runs";
import { holderSession } from "@/lib/session";
import { formatRelativeTime } from "@/lib/utils";

interface TicketSheetProps {
  ticketId: string | null;
  onClose: () => void;
  onAttachRef: (id: string) => void;
  onDiscussInNewChat: (id: string, title: string) => void;
  onWatchSession: (sessionId: string) => void;
  onInspectTicket: (id: string) => void;
}

export function TicketSheet({
  ticketId,
  onClose,
  onAttachRef,
  onDiscussInNewChat,
  onWatchSession,
  onInspectTicket,
}: TicketSheetProps) {
  const { writable } = useDeskLive();
  const [data, setData] = useState<TicketViewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ticketId) {
      setData(null);
      setError("");
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    deskClient
      .traceView(ticketId, abort.signal)
      .then((res) => {
        if (!abort.signal.aborted) setData(res);
      })
      .catch((err) => {
        if (!abort.signal.aborted) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [ticketId]);

  const ticket = data?.inspected ?? data?.ticket;
  const shown = data?.inspection ?? data;
  const run = data?.run;
  const runInfo = run ? runSummary(run) : null;
  const liveSession = holderSession(ticket?.holder);

  return (
    <Dialog open={!!ticketId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="overflow-hidden p-0">
        <div className="border-b border-border px-5 py-4 pr-11">
          <div className="flex flex-wrap items-center gap-1.5">
            {ticket?.project && (
              <Badge variant="outline" className="font-mono text-[11px]">
                {ticket.project}
              </Badge>
            )}
            {ticket?.kind && <Badge variant="secondary">{ticket.kind}</Badge>}
            {ticket?.status && (
              <Badge
                variant={
                  ticket.status === "closed"
                    ? "outline"
                    : ticket.status === "in_progress"
                      ? "info"
                      : "default"
                }
              >
                {ticket.resolution ? `${ticket.status} · ${ticket.resolution}` : ticket.status}
              </Badge>
            )}
          </div>
          <DialogTitle className="mt-2 text-base">{ticket?.title || ticketId}</DialogTitle>
          <DialogDescription className="mt-0.5 font-mono text-xs">
            {ticket?.id || ticketId}
            {ticket?.updated_at && ` · updated ${formatRelativeTime(ticket.updated_at)}`}
          </DialogDescription>

          {ticket && (
            <div className="mt-3 flex flex-wrap gap-2">
              {writable && (
                <>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => {
                      onAttachRef(ticket.id);
                      onClose();
                    }}
                  >
                    <Paperclip className="size-3" />
                    Attach to chat
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      onDiscussInNewChat(ticket.id, ticket.title || ticket.id);
                      onClose();
                    }}
                  >
                    <MessageSquarePlus className="size-3" />
                    Discuss in new chat
                  </Button>
                </>
              )}
              {liveSession && (
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => {
                    onWatchSession(liveSession);
                    onClose();
                  }}
                >
                  <Terminal className="size-3" />
                  Watch session
                </Button>
              )}
              {ticket.kind === "session" && (
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => {
                    onWatchSession(ticket.id);
                    onClose();
                  }}
                >
                  <Terminal className="size-3" />
                  Open transcript
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {loading && (
            <div className="space-y-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!loading && ticket && (
            <>
              {ticket.labels && ticket.labels.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {ticket.labels.map((label) => (
                    <Badge key={label} variant="outline" className="text-[11px]">
                      {label}
                    </Badge>
                  ))}
                </div>
              )}

              {ticket.body && (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground">Description</div>
                  <div className="rounded-lg border border-border bg-muted/25 p-3">
                    <Markdown
                      content={ticket.body}
                      onJobshopLink={(kind, id) => {
                        if (kind === "session") {
                          onWatchSession(id);
                          onClose();
                        } else {
                          onInspectTicket(id);
                        }
                      }}
                    />
                  </div>
                </div>
              )}

              {run && runInfo && run.steps && run.steps.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <GitBranch className="size-3.5" />
                      Run steps{runInfo.workflow ? ` (${runInfo.workflow})` : ""}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {runInfo.state}
                    </Badge>
                  </div>
                  <div className="space-y-1.5">
                    {run.steps.map((step) => {
                      const stepSess = holderSession(step.holder);
                      return (
                        <div
                          key={step.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onInspectTicket(step.id)}
                              className="cursor-pointer truncate font-medium hover:underline"
                            >
                              {stepLabel(step)}
                            </button>
                            <div className="truncate font-mono text-[10px] text-muted-foreground">
                              {step.id}
                              {step.pool ? ` · ${step.pool}` : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={
                                step.status === "closed"
                                  ? step.resolution === "failed"
                                    ? "destructive"
                                    : "success"
                                  : step.status === "in_progress"
                                    ? "info"
                                    : "secondary"
                              }
                              className="text-[10px]"
                            >
                              {step.status === "in_progress" && (
                                <Loader2 className="size-2.5 animate-spin" />
                              )}
                              {step.resolution || step.status}
                            </Badge>
                            {stepSess && (
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => {
                                  onWatchSession(stepSess);
                                  onClose();
                                }}
                                title="Watch step session"
                              >
                                <ExternalLink className="size-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {shown?.comments && shown.comments.length > 0 && (
                <>
                  <Separator />
                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-muted-foreground">
                      Comments ({shown.comments.length})
                    </div>
                    {shown.comments.map((cm) => (
                      <div
                        key={cm.id}
                        className="rounded-lg border border-border bg-muted/25 px-3 py-2.5 text-xs"
                      >
                        <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="font-medium text-foreground">{cm.author}</span>
                          <span>{formatRelativeTime(cm.created_at)}</span>
                        </div>
                        <Markdown
                          content={cm.body}
                          onJobshopLink={(kind, id) => {
                            if (kind === "session") {
                              onWatchSession(id);
                              onClose();
                            } else {
                              onInspectTicket(id);
                            }
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Dialog>
  );
}

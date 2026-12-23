import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Menu,
  MessageSquare,
  Search,
  Send,
} from "lucide-react";
import { useMemo, useState } from "react";
import { InlineText } from "@/components/InlineText";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useDeskLive } from "@/hooks/useDeskLive";
import { deskClient, type AttentionItem } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { formatRelativeTime } from "@/lib/utils";

interface AttentionViewProps {
  onOpenChat: (item: AttentionItem) => Promise<void>;
  onInspectTicket: (id: string) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
  onOpenMobileSidebar: () => void;
}

export function AttentionView({
  onOpenChat,
  onInspectTicket,
  onJobshopLink,
  onOpenMobileSidebar,
}: AttentionViewProps) {
  const { attention, writable, refresh } = useDeskLive();
  const [filter, setFilter] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [customNotes, setCustomNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return attention;
    return attention.filter((it) =>
      [it.kind, it.id, it.project, it.repo, it.ref, it.title, it.summary, it.context]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
    );
  }, [attention, filter]);

  async function handleAnswer(item: AttentionItem, optionId: number, note?: string) {
    const key = `${item.kind}:${item.id || item.title}`;
    setBusyKey(key);
    setError("");
    try {
      await deskClient.answerAttention({
        kind: item.kind,
        id: item.id || "",
        option: optionId,
        note: note?.trim() || undefined,
      });
      setCustomNotes((prev) => ({ ...prev, [key]: "" }));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleOpen(item: AttentionItem) {
    const key = `${item.kind}:${item.id || item.title}`;
    setBusyKey(key);
    setError("");
    try {
      await onOpenChat(item);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  }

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
          <Bell className="size-4 text-amber-500" />
          <h2 className="text-sm font-semibold tracking-tight">Attention</h2>
          <Badge variant={attention.length > 0 ? "warning" : "secondary"}>{attention.length}</Badge>
        </div>

        <div className="relative w-56 sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter attention…"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-center">
              <CheckCircle2 className="size-8 text-emerald-500/80" />
              <div className="text-sm font-medium">All clear</div>
              <p className="text-xs text-muted-foreground">
                {filter
                  ? "No waiting items match that filter."
                  : "Nothing is waiting on a human right now."}
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const key = `${item.kind}:${item.id || item.title}`;
              const isBusy = busyKey === key;
              const note = customNotes[key] || "";

              return (
                <Card key={key}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="warning">{item.kind}</Badge>
                        {item.project && (
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {item.project}
                          </Badge>
                        )}
                        {item.id && (
                          <button
                            type="button"
                            onClick={() => onInspectTicket(item.id!)}
                            className="cursor-pointer font-mono text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                          >
                            {item.id}
                          </button>
                        )}
                        {item.url ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
                          >
                            {item.ref || item.repo || "Link"}
                            <ExternalLink className="size-3" />
                          </a>
                        ) : item.ref || item.repo ? (
                          <span className="text-xs text-muted-foreground">
                            {[item.repo, item.ref].filter(Boolean).join(" ")}
                          </span>
                        ) : null}
                      </div>
                      {item.since && (
                        <span className="text-xs text-muted-foreground">
                          waiting {formatRelativeTime(item.since)}
                        </span>
                      )}
                    </div>

                    <CardTitle className="text-sm">
                      <InlineText text={item.title} onJobshopLink={onJobshopLink} />
                    </CardTitle>
                    {item.summary && (
                      <CardDescription>
                        <InlineText text={item.summary} onJobshopLink={onJobshopLink} />
                      </CardDescription>
                    )}
                  </CardHeader>

                  <CardContent className="space-y-3">
                    {item.context && (
                      <div className="rounded-lg border border-border bg-muted/35 p-3">
                        <Markdown content={item.context} onJobshopLink={onJobshopLink} />
                      </div>
                    )}

                    {item.options && item.options.length > 0 && writable && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2">
                          {item.options.map((opt) => (
                            <Button
                              key={opt.id}
                              size="sm"
                              variant={opt.recommended ? "default" : "outline"}
                              disabled={isBusy}
                              onClick={() => void handleAnswer(item, opt.id, note)}
                              title={opt.description}
                            >
                              {isBusy && <Loader2 className="size-3.5 animate-spin" />}
                              {opt.title}
                              {opt.recommended && (
                                <span className="ml-1 text-[10px] opacity-75">(recommended)</span>
                              )}
                            </Button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            value={note}
                            onChange={(e) =>
                              setCustomNotes((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            placeholder="Optional note with your choice…"
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <div className="text-[11px] text-muted-foreground">
                        {!writable && "Read-only (viewer)"}
                      </div>
                      <div className="flex items-center gap-2">
                        {item.id && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => onInspectTicket(item.id!)}
                          >
                            Inspect
                          </Button>
                        )}
                        {writable && item.id && (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => void handleOpen(item)}
                          >
                            {isBusy ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <MessageSquare className="size-3.5" />
                            )}
                            Open chat
                          </Button>
                        )}
                        {writable && item.options && item.options.length === 0 && note.trim() && (
                          <Button
                            size="xs"
                            disabled={isBusy}
                            onClick={() => void handleAnswer(item, 0, note)}
                          >
                            <Send className="size-3" />
                            Send
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

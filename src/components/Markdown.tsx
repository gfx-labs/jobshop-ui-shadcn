import { useMemo, type MouseEvent } from "react";
import { parseJobshopHref, type JobshopLinkKind } from "@/lib/jobshopLinks";
import { renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";

interface MarkdownProps {
  content: string;
  className?: string;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

export function Markdown({ content, className, onJobshopLink }: MarkdownProps) {
  const html = useMemo(() => renderMarkdown(content), [content]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!onJobshopLink) return;
    // Allow Cmd/Ctrl/Shift/Alt/middle-click to open the rewritten Desk URL in a new tab natively.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;

    const kind = anchor.getAttribute("data-jobshop-kind") as JobshopLinkKind | null;
    const id = anchor.getAttribute("data-jobshop-id");
    if (kind && id && (kind === "ticket" || kind === "session" || kind === "room")) {
      event.preventDefault();
      onJobshopLink(kind, id);
      return;
    }

    const parsed = parseJobshopHref(anchor.getAttribute("href") || "");
    if (!parsed) return;
    event.preventDefault();
    onJobshopLink(parsed.kind, parsed.id);
  }

  return (
    <div
      className={cn("desk-prose", className)}
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

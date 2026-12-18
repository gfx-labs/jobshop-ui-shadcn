import { useMemo, type MouseEvent } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";

interface MarkdownProps {
  content: string;
  className?: string;
  onJobshopLink?: (kind: "ticket" | "session", id: string) => void;
}

export function Markdown({ content, className, onJobshopLink }: MarkdownProps) {
  const html = useMemo(() => renderMarkdown(content), [content]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!onJobshopLink) return;
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    const match = href.match(/^jobshop:\/\/(ticket|session)\/(.+)$/i);
    if (!match) return;
    event.preventDefault();
    onJobshopLink(match[1].toLowerCase() as "ticket" | "session", decodeURIComponent(match[2]));
  }

  return (
    <div
      className={cn("desk-prose", className)}
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

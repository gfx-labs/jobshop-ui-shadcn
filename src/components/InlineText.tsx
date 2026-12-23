import { Fragment, useMemo, type MouseEvent } from "react";
import { parseInlineLinks, type JobshopLinkKind } from "@/lib/jobshopLinks";
import { cn } from "@/lib/utils";

interface InlineTextProps {
  text: string;
  className?: string;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

/**
 * Renders plain text (ticket/run titles, human chat messages) with safe clickable
 * `jobshop://` and `http(s)://` links without full block Markdown formatting.
 */
export function InlineText({ text, className, onJobshopLink }: InlineTextProps) {
  const parts = useMemo(() => parseInlineLinks(text), [text]);

  function handleJobshopClick(
    event: MouseEvent<HTMLAnchorElement>,
    kind: JobshopLinkKind,
    id: string,
  ) {
    event.stopPropagation();
    if (!onJobshopLink) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onJobshopLink(kind, id);
  }

  return (
    <span className={className}>
      {parts.map((part, i) => {
        if (!part.link) return <Fragment key={i}>{part.text}</Fragment>;
        if (part.link.external) {
          return (
            <a
              key={i}
              href={part.link.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"
            >
              {part.text}
            </a>
          );
        }
        const js = part.link.jobshop;
        return (
          <a
            key={i}
            href={part.link.href}
            data-jobshop-kind={js?.kind}
            data-jobshop-id={js?.id}
            onClick={(e) => js && handleJobshopClick(e, js.kind, js.id)}
            className={cn("jobshop-link")}
          >
            {part.text}
          </a>
        );
      })}
    </span>
  );
}

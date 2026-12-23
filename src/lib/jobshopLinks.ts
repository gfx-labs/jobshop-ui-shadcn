export type JobshopLinkKind = "ticket" | "session" | "room";

export interface ParsedJobshopLink {
  kind: JobshopLinkKind;
  id: string;
  /** Safe relative Desk URL so middle-click / Cmd+click open in a new tab works natively. */
  href: string;
}

export interface ResolvedInlineHref {
  href: string;
  external: boolean;
  jobshop?: ParsedJobshopLink;
}

export interface InlineTextPart {
  text: string;
  link?: ResolvedInlineHref;
}

const VALID_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:@-]*$/;
const JOBSHOP_URI = /^jobshop:\/\/(ticket|run|session|room)\/([^/?#\s]+)$/i;

/** Parse and validate a `jobshop://ticket|run|session|room/<id>` URI. Returns null if unsafe/invalid. */
export function parseJobshopHref(raw: string): ParsedJobshopLink | null {
  const match = JOBSHOP_URI.exec(raw.trim());
  if (!match) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  if (!VALID_ID.test(id)) return null;

  const rawKind = match[1].toLowerCase();
  const kind: JobshopLinkKind = rawKind === "run" ? "ticket" : (rawKind as JobshopLinkKind);

  const param = kind === "ticket" ? "ticket" : kind === "room" ? "room" : "session";
  return {
    kind,
    id,
    href: `?${param}=${encodeURIComponent(id)}`,
  };
}

/** Resolve any inline link destination (`jobshop://...` or `http(s)://...`). Unsafe URIs return null. */
export function resolveInlineHref(raw: string): ResolvedInlineHref | null {
  if (/^jobshop:\/\//i.test(raw.trim())) {
    const parsed = parseJobshopHref(raw);
    if (!parsed) return null;
    return { href: parsed.href, external: false, jobshop: parsed };
  }
  try {
    const url = new URL(raw);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return { href: raw, external: true };
    }
  } catch {
    // relative or malformed URL
  }
  return null;
}

// Matches either a Markdown link `[label](url)` or a bare `jobshop://(ticket|run|session|room)/<id>`.
const INLINE_TOKEN =
  /\[([^[\]]+)\]\(\s*(?:<([^<>\s]+)>|([^\s()<>]+))\s*(?:"[^"]*"|'[^']*')?\s*\)|\b(jobshop:\/\/(?:ticket|run|session|room)\/[a-zA-Z0-9%._:@-]+)/gi;

/**
 * Parse inline `[label](url)` and bare `jobshop://...` links out of plain text (titles, human messages).
 * Everything else stays literal text so React escapes it safely.
 */
export function parseInlineLinks(source: string | undefined | null): InlineTextPart[] {
  const text = source || "";
  if (!text) return [];

  const parts: InlineTextPart[] = [];
  let offset = 0;

  const pushPlain = (chunk: string) => {
    if (!chunk) return;
    const prev = parts.at(-1);
    if (prev && !prev.link) prev.text += chunk;
    else parts.push({ text: chunk });
  };

  for (const match of text.matchAll(INLINE_TOKEN)) {
    const index = match.index ?? 0;
    pushPlain(text.slice(offset, index));

    if (match[1] !== undefined) {
      // Markdown link `[label](url)`
      offset = index + match[0].length;
      const dest = match[2] || match[3] || "";
      const resolved = resolveInlineHref(dest);
      if (!resolved) {
        pushPlain(match[1]);
        continue;
      }
      parts.push({ text: match[1], link: resolved });
    } else if (match[4] !== undefined) {
      // Bare `jobshop://...` URL: trim trailing sentence punctuation like `.`, `,`, `:`, `;`
      let rawUri = match[4];
      let trailing = "";
      while (rawUri.length > 0 && /[.,;:!?]$/.test(rawUri)) {
        trailing = rawUri.slice(-1) + trailing;
        rawUri = rawUri.slice(0, -1);
      }
      offset = index + match[0].length;
      const resolved = resolveInlineHref(rawUri);
      if (!resolved) {
        pushPlain(match[0]);
      } else {
        parts.push({ text: resolved.jobshop?.id || rawUri, link: resolved });
        pushPlain(trailing);
      }
    }
  }

  pushPlain(text.slice(offset));
  return parts;
}

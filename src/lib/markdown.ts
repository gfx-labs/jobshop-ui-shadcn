import DOMPurify from "dompurify";
import { marked, type RendererObject, type TokenizerAndRendererExtension } from "marked";
import { parseJobshopHref } from "@/lib/jobshopLinks";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const jobshopAutoLink: TokenizerAndRendererExtension = {
  name: "jobshopAutoLink",
  level: "inline",
  start(src: string) {
    const idx = src.search(/jobshop:\/\//i);
    return idx >= 0 ? idx : undefined;
  },
  tokenizer(src: string) {
    const match = /^(jobshop:\/\/(?:ticket|run|session|room)\/[a-zA-Z0-9%._:@-]+)/i.exec(src);
    if (!match) return undefined;
    let raw = match[1];
    while (raw.length > 0 && /[.,;:!?]$/.test(raw)) {
      raw = raw.slice(0, -1);
    }
    const parsed = parseJobshopHref(raw);
    if (!parsed) return undefined;
    return {
      type: "jobshopAutoLink",
      raw,
      href: raw,
      text: parsed.id,
    };
  },
  renderer(token) {
    const rawHref = String(token.href || "");
    const parsed = parseJobshopHref(rawHref);
    if (!parsed) return escapeHtml(String(token.raw || ""));
    const label = escapeHtml(String(token.text || parsed.id));
    return `<a href="${escapeHtml(parsed.href)}" data-jobshop-kind="${parsed.kind}" data-jobshop-id="${escapeHtml(parsed.id)}">${label}</a>`;
  },
};

const linkRenderer: RendererObject = {
  link({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const rawHref = href || "";
    if (/^jobshop:\/\//i.test(rawHref)) {
      const parsed = parseJobshopHref(rawHref);
      if (!parsed) return text;
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return `<a href="${escapeHtml(parsed.href)}" data-jobshop-kind="${parsed.kind}" data-jobshop-id="${escapeHtml(parsed.id)}"${titleAttr}>${text}</a>`;
    }
    return false;
  },
};

marked.use({
  gfm: true,
  breaks: true,
  extensions: [jobshopAutoLink],
  renderer: linkRenderer,
});

if (typeof DOMPurify?.addHook === "function") {
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A") {
      const href = node.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href)) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      } else if (/^jobshop:\/\//i.test(href)) {
        const parsed = parseJobshopHref(href);
        if (parsed) {
          node.setAttribute("href", parsed.href);
          node.setAttribute("data-jobshop-kind", parsed.kind);
          node.setAttribute("data-jobshop-id", parsed.id);
        } else {
          node.removeAttribute("href");
        }
      }
    }
  });
}

export function parseMarkdownHtml(source: string): string {
  return marked.parse(source || "", { async: false });
}

export function renderMarkdown(source: string): string {
  const html = parseMarkdownHtml(source);
  return DOMPurify.sanitize(html, {
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|jobshop):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
    ADD_ATTR: ["data-jobshop-kind", "data-jobshop-id"],
  });
}

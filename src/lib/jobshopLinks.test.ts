import { describe, expect, it } from "vitest";
import { parseInlineLinks, parseJobshopHref, resolveInlineHref } from "@/lib/jobshopLinks";
import { parseMarkdownHtml } from "@/lib/markdown";

describe("parseJobshopHref", () => {
  it("parses ticket, run, session, and room links into Desk URLs", () => {
    expect(parseJobshopHref("jobshop://ticket/hed-003jn7r2br002")).toEqual({
      kind: "ticket",
      id: "hed-003jn7r2br002",
      href: "?ticket=hed-003jn7r2br002",
    });
    expect(parseJobshopHref("jobshop://run/hed-003jn7r2br002")).toEqual({
      kind: "ticket",
      id: "hed-003jn7r2br002",
      href: "?ticket=hed-003jn7r2br002",
    });
    expect(parseJobshopHref("jobshop://session/hed-s-003jn7g9k8002")).toEqual({
      kind: "session",
      id: "hed-s-003jn7g9k8002",
      href: "?session=hed-s-003jn7g9k8002",
    });
    expect(parseJobshopHref("jobshop://room/hwsolve-updates")).toEqual({
      kind: "room",
      id: "hwsolve-updates",
      href: "?room=hwsolve-updates",
    });
  });

  it("rejects unknown hosts and unsafe identifiers", () => {
    expect(parseJobshopHref("jobshop://command/delete")).toBeNull();
    expect(parseJobshopHref("jobshop://ticket/%2Fetc")).toBeNull();
    expect(parseJobshopHref("jobshop://ticket/foo/bar")).toBeNull();
    expect(resolveInlineHref("javascript:alert(1)")).toBeNull();
  });
});

describe("parseInlineLinks", () => {
  it("parses Markdown links and bare jobshop:// URLs while keeping punctuation outside", () => {
    const parts = parseInlineLinks(
      "See [run](jobshop://ticket/hed-1) and jobshop://session/hed-s-2, plus [docs](https://example.com).",
    );
    expect(parts).toHaveLength(7);
    expect(parts[6].text).toBe(".");
    expect(parts[1]).toEqual({
      text: "run",
      link: {
        href: "?ticket=hed-1",
        external: false,
        jobshop: { kind: "ticket", id: "hed-1", href: "?ticket=hed-1" },
      },
    });
    expect(parts[3]).toEqual({
      text: "hed-s-2",
      link: {
        href: "?session=hed-s-2",
        external: false,
        jobshop: { kind: "session", id: "hed-s-2", href: "?session=hed-s-2" },
      },
    });
    expect(parts[4].text).toBe(", plus ");
    expect(parts[5].link?.external).toBe(true);
  });
});

describe("parseMarkdownHtml jobshop:// links", () => {
  it("rewrites Markdown and bare jobshop:// links to Desk URLs with data attributes", () => {
    const html = parseMarkdownHtml(
      "Check [imx6ull-5in](jobshop://ticket/hed-1) and bare jobshop://room/hwsolve-updates and `jobshop://ticket/in-code`.",
    );
    expect(html).toContain('href="?ticket=hed-1"');
    expect(html).toContain('data-jobshop-kind="ticket"');
    expect(html).toContain('data-jobshop-id="hed-1"');
    expect(html).toContain('href="?room=hwsolve-updates"');
    expect(html).toContain('data-jobshop-kind="room"');
    expect(html).toContain("<code>jobshop://ticket/in-code</code>");
  });

  it("strips href on invalid jobshop:// destinations", () => {
    const html = parseMarkdownHtml("[bad](jobshop://command/delete)");
    expect(html).not.toContain("jobshop://command");
    expect(html).not.toContain("href=");
  });
});

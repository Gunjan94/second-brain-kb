import { describe, expect, it } from "vitest";
import { citationParts, formatCitation, getContext } from "../src/lib/citation";
import { createDocument } from "../src/lib/library";
import { buildSampleLibrary } from "../src/lib/sample";

const NOW = "2026-01-01T00:00:00.000Z";

describe("citations", () => {
  const sample = buildSampleLibrary(NOW);

  it("includes title, source, heading, chunk number and character range", () => {
    const d = sample[1];
    const c = d.chunks[1];
    const text = formatCitation(d, c);
    expect(text).toContain(d.title);
    expect(text).toContain(`(${d.source})`);
    expect(text).toContain(`chunk 2 of ${d.chunks.length}`);
    expect(text).toContain(`chars ${c.start.toLocaleString("en-US")}\u2013${c.end.toLocaleString("en-US")}`);
    if (c.heading) expect(text).toContain(`\u00a7 ${c.heading}`);
  });

  it("cites PDF pages and page ranges", () => {
    const pages = ["First page text is here for the test.", "Second page text is here for the test."];
    const d = createDocument({ title: "Report", source: "report.pdf", kind: "pdf", text: "", pages, now: NOW });
    const only = citationParts(d, d.chunks[0]);
    expect(only.page).toMatch(/^pp?\. \d/);
    const spanning = createDocument({
      title: "Span",
      source: "span.pdf",
      kind: "pdf",
      text: "",
      pages: ["x ".repeat(5) + "begins here and", "continues on the next page for a while."],
      now: NOW,
      chunkOptions: { target: 5000, max: 5000 },
    });
    expect(citationParts(spanning, spanning.chunks[0]).page).toBe("pp. 1\u20132");
  });

  it("omits the source in parentheses when it equals the title", () => {
    const d = createDocument({ title: "Same", source: "Same", kind: "note", text: "A short typed note body.", now: NOW });
    expect(formatCitation(d, d.chunks[0]).startsWith("Same \u00b7 chunk 1 of 1")).toBe(true);
  });

  it("citation offsets point at the exact cited text", () => {
    for (const d of sample) {
      for (const c of d.chunks) expect(d.text.slice(c.start, c.end)).toBe(c.text);
    }
  });
});

describe("surrounding context", () => {
  const d = buildSampleLibrary(NOW)[0];

  it("returns the cited chunk plus its neighbours, sliced from the document", () => {
    const mid = Math.min(1, d.chunks.length - 1);
    const ctx = getContext(d, mid, 1);
    expect(ctx.text).toBe(d.text.slice(ctx.start, ctx.end));
    expect(ctx.start).toBeLessThanOrEqual(d.chunks[mid].start);
    expect(ctx.end).toBeGreaterThanOrEqual(d.chunks[mid].end);
    expect(ctx.focus).toEqual({ start: d.chunks[mid].start, end: d.chunks[mid].end });
  });

  it("flags whether text exists before or after the window", () => {
    expect(getContext(d, 0, 0).hasBefore).toBe(false);
    expect(getContext(d, d.chunks.length - 1, 0).hasAfter).toBe(false);
    if (d.chunks.length > 2) {
      expect(getContext(d, 0, 0).hasAfter).toBe(true);
      expect(getContext(d, d.chunks.length - 1, 0).hasBefore).toBe(true);
    }
  });

  it("clamps out-of-range indexes", () => {
    expect(getContext(d, 999, 0).focus.end).toBe(d.chunks[d.chunks.length - 1].end);
    expect(getContext(d, -5, 0).focus.start).toBe(d.chunks[0].start);
  });
});

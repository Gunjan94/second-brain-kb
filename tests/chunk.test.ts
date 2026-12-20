import { describe, expect, it } from "vitest";
import { chunkText, findHeadings, pageForOffset } from "../src/lib/chunk";
import { createDocument, normalizeText } from "../src/lib/library";
import { SAMPLE_SOURCES } from "../src/lib/sample";

const paragraphs = Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1}. ${"Words go here and carry on for a while. ".repeat(6)}`.trim());
const long = paragraphs.join("\n\n");

describe("chunkText", () => {
  it("returns no chunks for empty text", () => {
    expect(chunkText("", "d")).toEqual([]);
  });

  it("makes chunk text exactly equal to the sliced source (exact citations)", () => {
    const chunks = chunkText(long, "d");
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.text).toBe(long.slice(c.start, c.end));
  });

  it("produces ordered, non-overlapping chunks with sequential indexes and ids", () => {
    const chunks = chunkText(long, "d");
    chunks.forEach((c, i) => {
      expect(c.index).toBe(i);
      expect(c.id).toBe(`d#${i}`);
      if (i > 0) expect(c.start).toBeGreaterThanOrEqual(chunks[i - 1].end);
    });
  });

  it("respects the target size on paragraph boundaries", () => {
    const chunks = chunkText(long, "d", { target: 600, max: 1000 });
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(1000);
    expect(chunks.every((c) => !c.text.startsWith("\n") && !c.text.endsWith("\n"))).toBe(true);
  });

  it("splits an oversized paragraph on sentences, then on whitespace", () => {
    const sentences = "One sentence ends here. ".repeat(100);
    const bySentence = chunkText(sentences, "s", { target: 300, max: 400 });
    expect(bySentence.length).toBeGreaterThan(5);
    for (const c of bySentence) {
      expect(c.text.length).toBeLessThanOrEqual(400);
      expect(c.text.endsWith(".")).toBe(true);
    }
    const noBreaks = "word ".repeat(500).trim();
    const hard = chunkText(noBreaks, "h", { target: 300, max: 300 });
    for (const c of hard) expect(c.text.length).toBeLessThanOrEqual(300);
    expect(hard.map((c) => c.text).join(" ")).toBe(noBreaks);
  });

  it("attaches the nearest preceding heading", () => {
    const md = "# Title\n\nIntro text here that is long enough.\n\n## Part two\n\nSecond section body text that follows.";
    const chunks = chunkText(md, "m", { target: 40, max: 80 });
    expect(chunks[0].heading).toBe("Title");
    expect(chunks[chunks.length - 1].heading).toBe("Part two");
    expect(findHeadings(md).map((h) => h.title)).toEqual(["Title", "Part two"]);
  });

  it("records page ranges when page starts are given", () => {
    const pages = ["Alpha page text goes on for a bit.", "Beta page text goes on for a bit.", "Gamma page text."];
    const doc = createDocument({ title: "P", source: "p.pdf", kind: "pdf", text: "", pages, now: "2026-01-01T00:00:00Z", chunkOptions: { target: 10, max: 200 } });
    expect(doc.pageStarts).toEqual([0, pages[0].length + 2, pages[0].length + pages[1].length + 4]);
    const gamma = doc.chunks.find((c) => c.text.includes("Gamma"))!;
    expect(gamma.pageStart).toBe(3);
    expect(doc.chunks.find((c) => c.text.includes("Alpha"))!.pageStart).toBe(1);
  });

  it("pageForOffset is one-based and handles boundaries", () => {
    expect(pageForOffset([0, 10, 20], 0)).toBe(1);
    expect(pageForOffset([0, 10, 20], 9)).toBe(1);
    expect(pageForOffset([0, 10, 20], 10)).toBe(2);
    expect(pageForOffset([0, 10, 20], 999)).toBe(3);
  });

  it("chunks every sample source with exact slices", () => {
    for (const s of SAMPLE_SOURCES) {
      const text = normalizeText(s.text);
      const chunks = chunkText(text, "x");
      expect(chunks.length).toBeGreaterThan(0);
      for (const c of chunks) expect(c.text).toBe(text.slice(c.start, c.end));
    }
  });
});

describe("createDocument", () => {
  it("normalises line endings and gives identical text an identical id", () => {
    const a = createDocument({ title: "A", source: "a.txt", kind: "txt", text: "Line one of the note.\r\n\r\nLine two of the note.\r\n" });
    const b = createDocument({ title: "B", source: "b.txt", kind: "txt", text: "Line one of the note.\n\nLine two of the note." });
    expect(a.id).toBe(b.id);
    expect(a.text).not.toContain("\r");
  });

  it("normalises tags", () => {
    const d = createDocument({ title: "T", source: "t", kind: "txt", text: "Some reasonable text here.", tags: ["#Reading List", "reading-list", "  "] });
    expect(d.tags).toEqual(["reading-list"]);
  });

  it("rejects text that is too short to index", () => {
    expect(() => createDocument({ title: "T", source: "t", kind: "txt", text: "tiny" })).toThrow(/not enough readable text/);
  });
});

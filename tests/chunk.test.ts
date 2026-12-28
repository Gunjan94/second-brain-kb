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

/** Every non-whitespace character of `text` must fall inside some chunk. */
function uncovered(text: string, chunks: Array<{ start: number; end: number }>): number[] {
  const covered = new Uint8Array(text.length);
  for (const c of chunks) covered.fill(1, c.start, c.end);
  const missing: number[] = [];
  for (let i = 0; i < text.length; i += 1) if (!covered[i] && !/\s/.test(text[i])) missing.push(i);
  return missing;
}

describe("chunk coverage", () => {
  const filler = "Plain words keep the paragraph going without any dots at all. ".repeat(25);

  it.each([
    ["e.g.", "Install the zebra tool, e.g. from the shelf today. "],
    ["a decimal", "Salinity rose to 3.5 percent at the jetty. "],
    ["a domain name", "Install the zebra tool from github.com/acme/zebra today. "],
    ["a version", "Upgrade to v1.2 before the survey starts. "],
  ])("keeps the opening sentence of a paragraph over 1,200 characters that contains %s", (_label, opening) => {
    const text = opening + filler;
    expect(text.length).toBeGreaterThan(1200);
    const chunks = chunkText(text, "d");
    expect(uncovered(text, chunks)).toEqual([]);
    expect(chunks[0].start).toBe(0);
    for (const c of chunks) expect(c.text).toBe(text.slice(c.start, c.end));
  });

  it("covers a dot-heavy paragraph in the middle of a document", () => {
    const text = `Intro paragraph.\n\n${"See e.g. section 3.5 at example.com (v1.2, etc.) for details. ".repeat(40)}\n\nOutro paragraph.`;
    expect(uncovered(text, chunkText(text, "d"))).toEqual([]);
  });

  it("covers every non-whitespace character of random texts (fuzz)", () => {
    let seed = 12345;
    const rand = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    const pieces = ["word", "e.g.", "3.5", "github.com", "etc.)", "v1.2", "end.", "what?", "wow!", "...", ".", "\u{1F600}", "\u65E5\u672C", "x".repeat(300)];
    const spaces = [" ", " ", " ", "  ", "\t", "\n", "\n\n", "\r\n"];
    for (let i = 0; i < 300; i += 1) {
      let text = "";
      const n = 20 + rand(400);
      for (let j = 0; j < n; j += 1) text += pieces[rand(pieces.length)] + spaces[rand(spaces.length)];
      text = normalizeText(text);
      const chunks = chunkText(text, "d");
      expect(uncovered(text, chunks), `case ${i}`).toEqual([]);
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

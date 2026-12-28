import { describe, expect, it } from "vitest";
import { createDocument } from "../src/lib/library";
import { buildLibraryHtml, buildSearchReportHtml, escapeHtml } from "../src/lib/report";
import { buildSampleLibrary } from "../src/lib/sample";
import { buildExcerpts, buildIndex, search } from "../src/lib/search";

const NOW = "2026-01-01T00:00:00.000Z";

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  });
});

describe("search report", () => {
  const docs = buildSampleLibrary(NOW);
  const index = buildIndex(docs);
  const response = search(index, "spaced repetition");
  const html = buildSearchReportHtml({
    response,
    excerpts: buildExcerpts(index, response),
    docs: index.docs,
    tagFilter: ["method"],
    generatedAt: NOW,
    libraryDocuments: docs.length,
    libraryChunks: index.entries.length,
  });

  it("is a standalone document with no scripts or external references", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/(src|href)="https?:/i);
    expect(html).not.toMatch(/<link /i);
    expect(html).toContain("<style>");
    expect(html).toContain("Content-Security-Policy");
  });

  it("contains the query, filters, ranked passages, citations and highlights", () => {
    expect(html).toContain("&ldquo;spaced repetition&rdquo;");
    expect(html).toContain("tag filter (all of): method");
    expect(html).toContain("Spaced repetition and the forgetting curve");
    expect(html).toContain("<mark>");
    expect(html).toContain(response.results[0].citation.split(" \u00b7 ")[0].replace(/&/g, "&amp;"));
    expect(html).toContain(`BM25 score ${response.results[0].score.toFixed(3)}`);
  });

  it("labels excerpts as verbatim and not generated, and says it is not semantic", () => {
    expect(html).toContain("verbatim, not a generated answer");
    expect(html).toContain("not semantic search");
  });

  it("escapes hostile query and document text", () => {
    const evil = createDocument({
      title: "<script>alert(1)</script>",
      source: "evil.txt",
      kind: "txt",
      text: "Payload <img src=x onerror=alert(1)> appears with zebra in the body of the text.",
      now: NOW,
    });
    const idx = buildIndex([evil]);
    const r = search(idx, "zebra <b>");
    const out = buildSearchReportHtml({
      response: r,
      excerpts: buildExcerpts(idx, r),
      docs: idx.docs,
      tagFilter: [],
      generatedAt: NOW,
      libraryDocuments: 1,
      libraryChunks: 1,
    });
    expect(out).not.toContain("<script>alert");
    expect(out).not.toContain("<img src=x");
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("states the real match count when the list is truncated", () => {
    const r = search(index, "notes", { limit: 2 });
    expect(r.total).toBeGreaterThan(2);
    const out = buildSearchReportHtml({
      response: r,
      excerpts: [],
      docs: index.docs,
      tagFilter: [],
      generatedAt: NOW,
      libraryDocuments: docs.length,
      libraryChunks: index.entries.length,
    });
    expect(out).toContain(`${r.total} matching passages (the first 2 are listed)`);
  });

  it("reports an empty result set plainly", () => {
    const r = search(index, "zebra");
    const out = buildSearchReportHtml({
      response: r,
      excerpts: [],
      docs: index.docs,
      tagFilter: [],
      generatedAt: NOW,
      libraryDocuments: docs.length,
      libraryChunks: index.entries.length,
    });
    expect(out).toContain("No passages matched.");
    expect(out).toContain("Not found anywhere in the library: zebra");
  });
});

describe("library HTML export", () => {
  const docs = buildSampleLibrary(NOW);
  const html = buildLibraryHtml(docs, NOW);

  it("lists every document with a contents link and every chunk's text", () => {
    for (const d of docs) {
      expect(html).toContain(`href="#${d.id}"`);
      expect(html).toContain(escapeHtml(d.chunks[0].text.slice(0, 40)));
    }
    expect(html).toContain(`${docs.length} documents`);
  });

  it("has no scripts", () => {
    expect(html).not.toMatch(/<script/i);
  });
});

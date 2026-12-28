import { describe, expect, it } from "vitest";
import { createDocument, filterByTags } from "../src/lib/library";
import { buildSampleLibrary } from "../src/lib/sample";
import { BM25_B, BM25_K1, RESULT_LIMIT, buildExcerpts, buildIndex, idf, makeSnippet, search, segmentText } from "../src/lib/search";

const NOW = "2026-01-01T00:00:00.000Z";

function doc(title: string, text: string, tags: string[] = []) {
  return createDocument({ title, source: `${title}.txt`, kind: "txt", text, tags, now: NOW });
}

describe("BM25 ranking", () => {
  const cats = doc("Cats", "Cats sleep a lot. A cat naps in the sun and purrs.");
  const dogs = doc("Dogs", "Dogs bark at strangers. A dog fetches the ball every morning.");
  const mix = doc(
    "Mixed",
    "This long document discusses many topics: gardening, weather, travel, cooking, music, painting, and finally one cat among many other things we might discuss at length.",
  );
  const index = buildIndex([cats, dogs, mix]);

  it("ranks the shortest, densest match first and breaks ties deterministically", () => {
    const r = search(index, "cat");
    expect(r.results.map((x) => x.docId)).toEqual([cats.id, mix.id]);
    expect(r.results[0].score).toBeGreaterThan(r.results[1].score);
    expect(search(index, "cat")).toEqual(r);
  });

  it("matches inflected forms and reports which query words matched", () => {
    const r = search(index, "cats");
    expect(r.results.length).toBe(2);
    expect(r.results[0].matched).toEqual(["cats"]);
  });

  it("reports words that appear nowhere", () => {
    const r = search(index, "cat zebra");
    expect(r.missing).toEqual(["zebra"]);
    expect(r.results.length).toBeGreaterThan(0);
  });

  it("returns nothing for empty queries, unknown words and empty libraries", () => {
    expect(search(index, "   ").results).toEqual([]);
    expect(search(index, "zebra").results).toEqual([]);
    expect(search(buildIndex([]), "cat").results).toEqual([]);
  });

  it("reports a query made only of common words instead of searching for them", () => {
    const r = search(index, "to be or not to be");
    expect(r.results).toEqual([]);
    expect(r.terms).toEqual([]);
    expect(r.missing).toEqual([]);
    expect(r.commonWordsOnly).toBe(true);
    expect(search(index, "the").commonWordsOnly).toBe(true);
    expect(search(index, "?!").commonWordsOnly).toBe(false);
    expect(search(index, "zebra").commonWordsOnly).toBe(false);
    expect(search(index, "the cat").commonWordsOnly).toBe(false);
  });

  it("gives rarer terms more weight (idf) and matches the textbook formula", () => {
    expect(idf(100, 1)).toBeGreaterThan(idf(100, 50));
    const manual = (() => {
      const entry = index.entries.find((e) => e.docId === cats.id)!;
      const f = entry.tf.get("cat")!;
      const norm = 1 - BM25_B + BM25_B * (entry.length / index.avgLength);
      return idf(index.entries.length, index.df.get("cat")!) * ((f * (BM25_K1 + 1)) / (f + BM25_K1 * norm));
    })();
    expect(search(index, "cat").results[0].score).toBeCloseTo(manual, 10);
  });

  it("prefers chunks matching more distinct query terms", () => {
    const a = doc("A", "Apples and oranges are both fruit sold at the market.");
    const b = doc("B", "Apples apples apples are red and crisp in autumn.");
    const r = search(buildIndex([a, b]), "apples oranges");
    expect(r.results[0].docId).toBe(a.id);
  });

  it("restricts results by document scope while keeping library-wide statistics", () => {
    const all = search(index, "cat");
    const scoped = search(index, "cat", { docIds: new Set([mix.id]) });
    expect(scoped.results.map((x) => x.docId)).toEqual([mix.id]);
    expect(scoped.results[0].score).toBeCloseTo(all.results.find((x) => x.docId === mix.id)!.score, 10);
  });

  it("applies tag filters with AND semantics", () => {
    const a = doc("A", "Alpha text for the filter test.", ["x", "y"]);
    const b = doc("B", "Beta text for the filter test.", ["x"]);
    expect(filterByTags([a, b], ["x"]).length).toBe(2);
    expect(filterByTags([a, b], ["x", "y"]).map((d) => d.title)).toEqual(["A"]);
    expect(filterByTags([a, b], []).length).toBe(2);
  });

  it("finds the right sample documents", () => {
    const sample = buildSampleLibrary(NOW);
    const idx = buildIndex(sample);
    const r = search(idx, "forgetting curve spaced repetition");
    expect(idx.docs.get(r.results[0].docId)!.title).toBe("Spaced repetition and the forgetting curve");
    const orphan = search(idx, "orphan notes");
    expect(idx.docs.get(orphan.results[0].docId)!.title).toMatch(/Linking notes|Writing to think/);
  });
});

describe("result limit", () => {
  const many = buildIndex(Array.from({ length: 120 }, (_, i) => doc(`Note ${i}`, `Note ${i} mentions the zebra herd and its watering hole.`)));

  it("builds snippets for the first RESULT_LIMIT results only and reports the real total", () => {
    const r = search(many, "zebra");
    expect(RESULT_LIMIT).toBe(50);
    expect(r.results).toHaveLength(RESULT_LIMIT);
    expect(r.total).toBe(120);
    expect(r.totalDocuments).toBe(120);
    expect(r.results.map((x) => x.rank)).toEqual(Array.from({ length: RESULT_LIMIT }, (_, i) => i + 1));
  });

  it("lets the caller choose a different limit", () => {
    const r = search(many, "zebra", { limit: 3 });
    expect(r.results).toHaveLength(3);
    expect(r.total).toBe(120);
  });

  it("reports total equal to the result count when under the limit", () => {
    const r = search(many, "zebra", { docIds: new Set([many.entries[0].docId, many.entries[1].docId]) });
    expect(r.total).toBe(2);
    expect(r.totalDocuments).toBe(2);
    expect(r.results).toHaveLength(2);
  });
});

describe("snippets and highlighting", () => {
  it("segments text so only query hits are marked", () => {
    const segs = segmentText("Linked notes help. More notes.", new Set(["note"]));
    expect(segs.filter((s) => s.hit).map((s) => s.text)).toEqual(["notes", "notes"]);
    expect(segs.map((s) => s.text).join("")).toBe("Linked notes help. More notes.");
  });

  it("marks the focus range independently of hits", () => {
    const text = "alpha beta gamma delta";
    const segs = segmentText(text, new Set(["gamma"]), { start: 6, end: 16 });
    expect(segs.map((s) => s.text).join("")).toBe(text);
    expect(segs.filter((s) => s.focus).map((s) => s.text).join("")).toBe("beta gamma");
    expect(segs.find((s) => s.hit)!.focus).toBe(true);
  });

  it("centres a long chunk's snippet on the densest cluster and reports absolute offsets", () => {
    const filler = "lorem ipsum dolor sit amet ".repeat(30);
    const text = `${filler}the zebra met a giraffe near the river. ${filler}`;
    const snip = makeSnippet(text, 1000, new Set(["zebra", "giraffe"]), 200);
    const flat = snip.segments.map((s) => s.text).join("");
    expect(flat).toContain("zebra");
    expect(snip.leading).toBe(true);
    expect(snip.trailing).toBe(true);
    expect(snip.start).toBeGreaterThan(1000);
    expect(text.slice(snip.start - 1000, snip.end - 1000)).toBe(flat);
  });
});

describe("extractive excerpts", () => {
  const sample = buildSampleLibrary(NOW);
  const idx = buildIndex(sample);

  it("copies a sentence verbatim from the cited chunk and never invents text", () => {
    const r = search(idx, "recall flashcards retrieval");
    const excerpts = buildExcerpts(idx, r);
    expect(excerpts.length).toBeGreaterThan(0);
    for (const e of excerpts) {
      const d = idx.docs.get(e.docId)!;
      const quoted = e.segments.map((s) => s.text).join("").replace(/\u2026$/, "");
      expect(d.text.slice(e.start, e.end)).toBe(quoted);
      expect(e.citation).toContain(d.title);
    }
  });

  it("is deterministic and limited to the requested count", () => {
    const r = search(idx, "notes");
    expect(buildExcerpts(idx, r, 2).length).toBe(2);
    expect(buildExcerpts(idx, r, 2)).toEqual(buildExcerpts(idx, r, 2));
  });
});

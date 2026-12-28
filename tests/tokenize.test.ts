import { describe, expect, it } from "vitest";
import { findHits, indexTerms, parseQuery, stem, tokenize } from "../src/lib/tokenize";

describe("stem", () => {
  it("folds common English inflections together", () => {
    expect(stem("notes")).toBe(stem("note"));
    expect(stem("linking")).toBe("link");
    expect(stem("links")).toBe("link");
    expect(stem("connected")).toBe("connect");
    expect(stem("memories")).toBe("memory");
    expect(stem("processes")).toBe("process");
    expect(stem("running")).toBe("run");
    expect(stem("searches")).toBe("search");
  });

  it("leaves short words, numbers and -ss/-us/-is words alone", () => {
    expect(stem("bus")).toBe("bus");
    expect(stem("2026")).toBe("2026");
    expect(stem("class")).toBe("class");
    expect(stem("status")).toBe("status");
    expect(stem("analysis")).toBe("analysis");
  });

  it("is documented as light: it does not unify every variant", () => {
    expect(stem("making")).not.toBe(stem("make"));
  });
});

describe("tokenize", () => {
  it("returns exact offsets into the source text", () => {
    const text = "Héllo, wörld! It's 2026.";
    for (const t of tokenize(text)) expect(text.slice(t.start, t.end)).toBe(t.raw);
  });

  it("strips diacritics for matching and flags stopwords", () => {
    const tokens = tokenize("The café is open");
    expect(tokens.map((t) => t.norm)).toEqual(["the", "cafe", "is", "open"]);
    expect(tokens.map((t) => t.stop)).toEqual([true, false, true, false]);
  });

  it("keeps digits and drops one-letter words", () => {
    expect(indexTerms("a 7 b cat")).toEqual(["7", "cat"]);
  });

  it("is deterministic", () => {
    const text = "Spaced repetition schedules reviews at growing intervals.";
    expect(tokenize(text)).toEqual(tokenize(text));
  });
});

describe("parseQuery", () => {
  it("deduplicates by stem and keeps the first label", () => {
    const terms = parseQuery("note Notes linking Links");
    expect(terms.map((t) => t.stem)).toEqual(["note", "link"]);
    expect(terms[0].label).toBe("note");
  });

  it("drops stopwords, and returns no terms when only stopwords are left", () => {
    expect(parseQuery("the history of notes").map((t) => t.stem)).toEqual(["history", "note"]);
    expect(parseQuery("to be or not to be")).toEqual([]);
  });

  it("treats apostrophe forms of stopwords as stopwords", () => {
    expect(parseQuery("that's cat").map((t) => t.stem)).toEqual(["cat"]);
    expect(indexTerms("It\u2019s the cat, and he's asleep")).toEqual(["cat", "asleep"]);
  });

  it("returns nothing for punctuation only", () => {
    expect(parseQuery("?!  --")).toEqual([]);
  });
});

describe("findHits", () => {
  it("finds inflected forms in the text", () => {
    const text = "Linking notes: one linked note beats ten loose notes.";
    const hits = findHits(text, new Set(["link"]));
    expect(hits.map((h) => text.slice(h.start, h.end))).toEqual(["Linking", "linked"]);
  });
});

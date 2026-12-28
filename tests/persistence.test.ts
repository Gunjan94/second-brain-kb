import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { LibraryError, createDocument, mergeDocuments, parseLibrary, serializeLibrary } from "../src/lib/library";
import { buildIndex, search } from "../src/lib/search";
import type { DocumentRecord } from "../src/lib/types";
import { buildSampleLibrary } from "../src/lib/sample";
import { LibraryStore } from "../src/lib/store";

const NOW = "2026-01-01T00:00:00.000Z";
const sample = buildSampleLibrary(NOW);

describe("IndexedDB library store", () => {
  let store: LibraryStore;
  beforeEach(() => {
    store = new LibraryStore(new IDBFactory());
  });

  it("starts empty", async () => {
    expect(await store.loadAll()).toEqual({ documents: [], rebuilt: 0, dropped: 0 });
  });

  it("round-trips whole documents including chunks", async () => {
    await store.putMany(sample);
    const { documents: loaded, rebuilt, dropped } = await store.loadAll();
    expect([rebuilt, dropped]).toEqual([0, 0]);
    expect(loaded.length).toBe(sample.length);
    const byId = new Map(loaded.map((d) => [d.id, d]));
    for (const d of sample) expect(byId.get(d.id)).toEqual(d);
  });

  it("survives closing and reopening the database", async () => {
    const factory = new IDBFactory();
    const first = new LibraryStore(factory);
    await first.putMany(sample);
    await first.close();
    const second = new LibraryStore(factory);
    expect((await second.loadAll()).documents.length).toBe(sample.length);
  });

  it("updates in place, removes one document", async () => {
    await store.putMany(sample);
    await store.putMany([{ ...sample[0], tags: ["changed"] }]);
    expect((await store.loadAll()).documents.find((d) => d.id === sample[0].id)!.tags).toEqual(["changed"]);
    await store.remove(sample[0].id);
    expect((await store.loadAll()).documents.length).toBe(sample.length - 1);
  });

  describe("damaged records", () => {
    const put = (...records: unknown[]) => store.putMany(records as DocumentRecord[]);
    const good = sample[0];
    const longDoc = () =>
      createDocument({
        title: "Long",
        source: "long.txt",
        kind: "txt",
        text: Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1}. ${"Words go here and carry on for a while. ".repeat(6)}`.trim()).join("\n\n"),
        now: NOW,
      });

    it("rebuilds a record that has no chunks, so the app does not crash on it", async () => {
      await put({ ...good, chunks: undefined }, sample[1]);
      const { documents, rebuilt, dropped } = await store.loadAll();
      expect([documents.length, rebuilt, dropped]).toEqual([2, 1, 0]);
      const hits = search(buildIndex(documents), "spaced repetition");
      expect(hits.results.length).toBeGreaterThan(0);
    });

    it("drops records that have no usable text and counts them", async () => {
      await put({ id: "no-text", title: "x" }, { id: "blank", title: "x", text: "  \n " }, { id: "bare" }, good);
      const { documents, rebuilt, dropped } = await store.loadAll();
      expect(documents.map((d) => d.id)).toEqual([good.id]);
      expect([rebuilt, dropped]).toEqual([0, 3]);
    });

    it("keeps a record whose title is missing but whose text is readable", async () => {
      await put({ id: "no-title", text: "Some text long enough to index." }, good);
      const { documents, rebuilt, dropped } = await store.loadAll();
      expect(documents.map((d) => d.title)).toContain("Untitled");
      expect([documents.length, rebuilt, dropped]).toEqual([2, 1, 0]);
    });

    it("keeps one copy when two records hold the same text", async () => {
      await put(good, { ...good, id: "stale-key" });
      const { documents, rebuilt, dropped } = await store.loadAll();
      expect(documents.map((d) => d.id)).toEqual([good.id]);
      expect([rebuilt, dropped]).toEqual([0, 1]);
    });

    it("rebuilds chunks with a wrong index, a wrong id, a bad page number or a gap in the text", async () => {
      const long = longDoc();
      const wrongIndex = { ...long, chunks: long.chunks.map((c, i) => (i === 0 ? { ...c, index: 7 } : c)) };
      const wrongId = { ...long, chunks: long.chunks.map((c, i) => (i === 1 ? { ...c, id: "x#1" } : c)) };
      const badPage = { ...long, chunks: long.chunks.map((c, i) => (i === 1 ? { ...c, pageStart: "2" } : c)) };
      const gap = { ...long, chunks: long.chunks.filter((_, i) => i !== 1).map((c, i) => ({ ...c, index: i, id: `${long.id}#${i}` })) };
      for (const bad of [wrongIndex, wrongId, badPage, gap]) {
        const { documents, rebuilt } = parseLibrary(JSON.stringify({ format: "second-brain-kb.library", version: 1, documents: [bad] }));
        expect(rebuilt).toBe(1);
        documents[0].chunks.forEach((c, i) => expect(c.index).toBe(i));
        const covered = documents[0].chunks.map((c) => c.text).join("");
        expect(covered.replace(/\s/g, "")).toBe(long.text.replace(/\s/g, ""));
      }
    });

    it("rebuilds chunks that overlap or arrive out of order", () => {
      const long = longDoc();
      const swapped = { ...long, chunks: [long.chunks[1], long.chunks[0], ...long.chunks.slice(2)].map((c, i) => ({ ...c, index: i, id: `${long.id}#${i}` })) };
      const { rebuilt } = parseLibrary(JSON.stringify({ format: "second-brain-kb.library", version: 1, documents: [swapped] }));
      expect(rebuilt).toBe(1);
    });
  });

  it("replaceAll swaps the library atomically", async () => {
    await store.putMany(sample);
    await store.replaceAll(sample.slice(0, 2));
    expect((await store.loadAll()).documents.length).toBe(2);
  });
});

describe("library JSON export/import", () => {
  it("round-trips losslessly", () => {
    const parsed = parseLibrary(serializeLibrary(sample, NOW));
    expect(parsed.rebuilt).toBe(0);
    expect(parsed.documents).toEqual(sample);
  });

  it("includes a format marker, version and timestamp", () => {
    const file = JSON.parse(serializeLibrary(sample, NOW));
    expect(file).toMatchObject({ format: "second-brain-kb.library", version: 1, exportedAt: NOW });
    expect(file.documents.length).toBe(sample.length);
  });

  it("rebuilds chunks that do not match their text (tampered or older export)", () => {
    const file = JSON.parse(serializeLibrary(sample, NOW));
    file.documents[0].chunks[0].text = "tampered";
    file.documents[1].chunks = [];
    const parsed = parseLibrary(JSON.stringify(file));
    expect(parsed.rebuilt).toBe(2);
    for (const d of parsed.documents) for (const c of d.chunks) expect(d.text.slice(c.start, c.end)).toBe(c.text);
  });

  it("rejects invalid files with readable errors", () => {
    expect(() => parseLibrary("not json")).toThrow(LibraryError);
    expect(() => parseLibrary(JSON.stringify({ format: "other" }))).toThrow(/not a Second Brain KB/);
    expect(() => parseLibrary(JSON.stringify({ format: "second-brain-kb.library", version: 99, documents: [] }))).toThrow(/Unsupported/);
    expect(() => parseLibrary(JSON.stringify({ format: "second-brain-kb.library", version: 1, documents: [{}] }))).toThrow(/missing/);
  });

  it("merge skips documents already present", () => {
    const first = mergeDocuments([], sample.slice(0, 3));
    const second = mergeDocuments(first.documents, sample);
    expect(second.added.length).toBe(sample.length - 3);
    expect(second.duplicates.length).toBe(3);
    expect(second.documents.length).toBe(sample.length);
  });
});

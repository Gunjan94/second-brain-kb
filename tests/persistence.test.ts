import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { LibraryError, mergeDocuments, parseLibrary, serializeLibrary } from "../src/lib/library";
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
    expect(await store.loadAll()).toEqual([]);
  });

  it("round-trips whole documents including chunks", async () => {
    await store.putMany(sample);
    const loaded = await store.loadAll();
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
    expect((await second.loadAll()).length).toBe(sample.length);
  });

  it("updates in place, removes one document and clears all", async () => {
    await store.putMany(sample);
    await store.putMany([{ ...sample[0], tags: ["changed"] }]);
    expect((await store.loadAll()).find((d) => d.id === sample[0].id)!.tags).toEqual(["changed"]);
    await store.remove(sample[0].id);
    expect((await store.loadAll()).length).toBe(sample.length - 1);
    await store.clear();
    expect(await store.loadAll()).toEqual([]);
  });

  it("replaceAll swaps the library atomically", async () => {
    await store.putMany(sample);
    await store.replaceAll(sample.slice(0, 2));
    expect((await store.loadAll()).length).toBe(2);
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

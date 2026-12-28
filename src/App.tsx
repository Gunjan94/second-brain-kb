import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmImportDialog, ConfirmRemoveDialog, NoteDialog } from "./components/Dialogs";
import { Reader, type ReaderMode } from "./components/Reader";
import { Results } from "./components/Results";
import { Shelf, type ActivityItem } from "./components/Shelf";
import { dateStamp, downloadText } from "./lib/download";
import { ingestFile } from "./lib/extract";
import {
  allTags,
  createDocument,
  filterByTags,
  libraryStats,
  mergeDocuments,
  parseLibrary,
  parseTags,
  serializeLibrary,
  type ParsedLibrary,
} from "./lib/library";
import { buildLibraryHtml, buildSearchReportHtml } from "./lib/report";
import { buildSampleLibrary } from "./lib/sample";
import { buildExcerpts, buildIndex, search } from "./lib/search";
import { LibraryStore } from "./lib/store";
import { readStorageInfo, requestPersistence, type StorageInfo } from "./lib/storage";
import type { DocumentRecord } from "./lib/types";

interface ReaderState {
  docId: string;
  chunkIndex: number;
  mode: ReaderMode;
}

interface PendingImport {
  fileName: string;
  parsed: ParsedLibrary;
}

let activityId = 0;

export default function App() {
  const store = useMemo(() => {
    try {
      return new LibraryStore();
    } catch {
      return null;
    }
  }, []);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const docsRef = useRef<DocumentRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [persistError, setPersistError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [uploadTags, setUploadTags] = useState("");
  const [reader, setReader] = useState<ReaderState | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [storage, setStorage] = useState<StorageInfo>({ supported: false });
  const importInput = useRef<HTMLInputElement>(null);

  const commit = useCallback((next: DocumentRecord[]) => {
    docsRef.current = next;
    setDocs(next);
  }, []);

  const persist = useCallback(
    async (op: (s: LibraryStore) => Promise<void>) => {
      if (!store) {
        setPersistError("IndexedDB is not available in this browser, so the library lives only in this tab.");
        return;
      }
      try {
        await op(store);
        setPersistError(null);
      } catch (error) {
        const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        setPersistError(`Could not save to browser storage (${reason}). The library is only in this tab. Save a JSON backup now.`);
      }
      setStorage(await readStorageInfo());
    },
    [store],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = store ? await store.loadAll() : null;
        if (loaded && !cancelled) {
          commit(loaded.documents);
          if (loaded.rebuilt + loaded.dropped > 0) {
            const parts = [
              loaded.rebuilt > 0 ? `updated the search data of ${loaded.rebuilt} document${loaded.rebuilt === 1 ? "" : "s"} (character ranges in their citations may have changed)` : "",
              loaded.dropped > 0 ? `removed ${loaded.dropped} unreadable or duplicate saved record${loaded.dropped === 1 ? "" : "s"}` : "",
            ].filter(Boolean);
            setNotice(`Marginalia ${parts.join(" and ")}.`);
            await persist((s) => s.replaceAll(loaded.documents));
          }
        }
      } catch (error) {
        if (!cancelled) {
          setPersistError(`Could not read browser storage (${error instanceof Error ? error.message : String(error)}).`);
        }
      }
      if (!cancelled) {
        setLoaded(true);
        setStorage(await readStorageInfo());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store, commit, persist]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  const index = useMemo(() => buildIndex(docs), [docs]);
  const stats = useMemo(() => libraryStats(docs), [docs]);
  const tags = useMemo(() => allTags(docs), [docs]);
  const visibleDocs = useMemo(() => filterByTags(docs, activeTags), [docs, activeTags]);
  const scope = useMemo(() => new Set(visibleDocs.map((d) => d.id)), [visibleDocs]);

  const trimmedQuery = deferredQuery.trim();
  const response = useMemo(
    () => (trimmedQuery ? search(index, trimmedQuery, { docIds: activeTags.length > 0 ? scope : undefined }) : null),
    [index, trimmedQuery, scope, activeTags.length],
  );
  const excerpts = useMemo(() => (response ? buildExcerpts(index, response) : []), [index, response]);

  const addDocuments = useCallback(
    async (incoming: DocumentRecord[]) => {
      const merged = mergeDocuments(docsRef.current, incoming);
      commit(merged.documents);
      setActivity((prev) =>
        [
          ...merged.added.map((d) => ({
            id: ++activityId,
            name: d.title,
            status: "ok" as const,
            message: `Added \u00b7 ${d.chunks.length} chunk${d.chunks.length === 1 ? "" : "s"}`,
          })),
          ...merged.duplicates.map((d) => ({
            id: ++activityId,
            name: d.title,
            status: "duplicate" as const,
            message: "Already in the library (same text), skipped",
          })),
          ...prev,
        ].slice(0, 8),
      );
      await persist((s) => s.putMany(merged.added));
      return merged;
    },
    [commit, persist],
  );

  const handleFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setBusy(true);
      const ok: DocumentRecord[] = [];
      const failures: ActivityItem[] = [];
      for (const file of files) {
        try {
          ok.push(await ingestFile(file, uploadTags));
        } catch (error) {
          failures.push({
            id: ++activityId,
            name: file.name,
            status: "error",
            message: error instanceof Error ? error.message : "Could not read this file.",
          });
        }
      }
      if (failures.length > 0) setActivity((prev) => [...failures, ...prev].slice(0, 8));
      if (ok.length > 0) await addDocuments(ok);
      setBusy(false);
    },
    [addDocuments, uploadTags],
  );

  const handleNote = async (note: { title: string; text: string; tags: string }) => {
    setNoteOpen(false);
    try {
      const doc = createDocument({
        title: note.title || "Untitled note",
        source: "typed note",
        kind: "note",
        text: note.text,
        tags: parseTags(note.tags),
      });
      await addDocuments([doc]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add the note.");
    }
  };

  const handleSample = async () => {
    const merged = await addDocuments(buildSampleLibrary());
    setNotice(
      merged.added.length > 0
        ? `Added ${merged.added.length} sample documents.`
        : "The sample documents are already in your library.",
    );
  };

  const confirmRemove = async () => {
    const id = removing;
    setRemoving(null);
    if (!id) return;
    const next = docsRef.current.filter((d) => d.id !== id);
    commit(next);
    setReader((r) => (r?.docId === id ? null : r));
    await persist((s) => s.remove(id));
    setNotice("Document removed.");
  };

  const saveTags = async (docId: string, nextTags: string[]) => {
    const next = docsRef.current.map((d) => (d.id === docId ? { ...d, tags: nextTags } : d));
    commit(next);
    const updated = next.find((d) => d.id === docId);
    if (updated) await persist((s) => s.putMany([updated]));
    setNotice("Tags saved.");
  };

  const exportJson = () => {
    downloadText(`second-brain-library-${dateStamp()}.json`, serializeLibrary(docsRef.current), "application/json");
    setNotice(`Saved ${docsRef.current.length} documents to a JSON file.`);
  };

  const exportLibraryHtml = () => {
    downloadText(`second-brain-library-${dateStamp()}.html`, buildLibraryHtml(docsRef.current, new Date().toISOString()), "text/html");
  };

  const exportReport = () => {
    if (!response) return;
    const html = buildSearchReportHtml({
      response,
      excerpts,
      docs: index.docs,
      tagFilter: activeTags,
      generatedAt: new Date().toISOString(),
      libraryDocuments: stats.documents,
      libraryChunks: stats.chunks,
    });
    downloadText(`search-report-${dateStamp()}.html`, html, "text/html");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseLibrary(await file.text());
      setPendingImport({ fileName: file.name, parsed });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not read that library file.");
    }
  };

  const applyImport = async (mode: "merge" | "replace") => {
    const pending = pendingImport;
    setPendingImport(null);
    if (!pending) return;
    if (mode === "merge") {
      const merged = await addDocuments(pending.parsed.documents);
      setNotice(`Merged ${merged.added.length} new documents (${merged.duplicates.length} already present).`);
    } else {
      const next = pending.parsed.documents;
      commit(next);
      setReader(null);
      await persist((s) => s.replaceAll(next));
      setNotice(`Library replaced with ${next.length} documents.`);
    }
  };

  const openSource = (docId: string, chunkIndex: number, mode: ReaderMode = "context") => setReader({ docId, chunkIndex, mode });

  const readerDoc = reader ? index.docs.get(reader.docId) : undefined;
  const removingDoc = removing ? index.docs.get(removing) : undefined;
  const importPreview = pendingImport
    ? (() => {
        const ids = new Set(docs.map((d) => d.id));
        const existing = pendingImport.parsed.documents.filter((d) => ids.has(d.id)).length;
        return { total: pendingImport.parsed.documents.length, existing, fresh: pendingImport.parsed.documents.length - existing };
      })()
    : null;

  const sortedForOverview = useMemo(() => [...visibleDocs].sort((a, b) => b.addedAt.localeCompare(a.addedAt)), [visibleDocs]);

  return (
    <div className={`app${readerDoc ? " reader-open" : ""}`}>
      <header className="masthead">
        <div className="brand">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M7 3h15a3 3 0 0 1 3 3v21a2 2 0 0 1-2 2H9a3 3 0 0 1-3-3V4a1 1 0 0 1 1-1z" fill="#4338ca" />
            <path d="M10 3v26" stroke="#fbf6ea" strokeWidth="1.2" opacity=".5" />
            <path d="M16 3v11l3-2.4 3 2.4V3z" fill="#f7e08a" />
          </svg>
          <div>
            <h1>Marginalia</h1>
            <p>A private reading room for your notes</p>
          </div>
        </div>
        <nav className="actions" aria-label="Library actions">
          <button className="btn" onClick={exportJson} disabled={docs.length === 0}>
            Save library (JSON)
          </button>
          <button className="btn" onClick={() => importInput.current?.click()}>
            Load library (JSON)
          </button>
          <button className="btn" onClick={exportLibraryHtml} disabled={docs.length === 0}>
            Library as HTML
          </button>
          <input
            ref={importInput}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="Load library file"
            data-testid="import-input"
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </nav>
      </header>

      {persistError && (
        <div className="banner error" role="alert">
          {persistError}
        </div>
      )}

      <div className="layout">
        <Shelf
          tags={tags}
          activeTags={activeTags}
          onToggleTag={(t) => setActiveTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}
          onClearTags={() => setActiveTags([])}
          uploadTags={uploadTags}
          onUploadTags={setUploadTags}
          onFiles={(f) => void handleFiles(f)}
          onNote={() => setNoteOpen(true)}
          onSample={() => void handleSample()}
          activity={activity}
          busy={busy}
          stats={stats}
          storage={storage}
          onPersist={async () => {
            const granted = await requestPersistence();
            setStorage(await readStorageInfo());
            setNotice(granted ? "The browser agreed to keep this data." : "The browser declined. It decides based on usage and engagement.");
          }}
        />

        <main className="room">
          <form className="searchbar" role="search" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="q">Search your library</label>
            <div className="search-input">
              <input
                id="q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={docs.length === 0 ? "Add a document first, then search it" : "Try: spaced repetition, orphan notes, quote the source\u2026"}
                autoComplete="off"
                spellCheck={false}
              />
              {query && (
                <button type="button" className="icon-btn" onClick={() => setQuery("")} aria-label="Clear search">
                  &times;
                </button>
              )}
            </div>
            <p className="muted small">
              Keyword search ranked with BM25 on stemmed words. It matches the words you type, not their meaning.
              {activeTags.length > 0 && <> Limited to tags: <strong>{activeTags.join(" + ")}</strong>.</>}
            </p>
          </form>

          {!loaded ? (
            <p className="muted">Opening your library&hellip;</p>
          ) : docs.length === 0 ? (
            <section className="empty" data-testid="empty-state">
              <h2>An empty shelf</h2>
              <p>
                Drop in TXT, Markdown, PDF or Word files, or write a note. Marginalia splits them into passages, indexes
                them in this browser, and lets you search with exact citations. Nothing leaves your machine.
              </p>
              <div className="row">
                <button className="btn primary" onClick={() => void handleSample()}>
                  Load the sample library
                </button>
                <button className="btn" onClick={() => setNoteOpen(true)}>
                  Write a note
                </button>
              </div>
            </section>
          ) : response ? (
            <Results
              response={response}
              excerpts={excerpts}
              docs={index.docs}
              openKey={reader ? `${reader.docId}:${reader.chunkIndex}` : null}
              onOpen={(d, c) => openSource(d, c)}
              onDownloadReport={exportReport}
            />
          ) : (
            <section aria-label="Documents">
              <div className="results-head">
                <h2 className="section-title">
                  {activeTags.length > 0 ? `Documents tagged ${activeTags.join(" + ")}` : "Everything on the shelf"}
                </h2>
                <p className="muted">
                  {visibleDocs.length} of {docs.length} document{docs.length === 1 ? "" : "s"}
                </p>
              </div>
              {visibleDocs.length === 0 && <p className="muted">No document has all the selected tags.</p>}
              <ul className="doc-grid">
                {sortedForOverview.map((d) => (
                  <li key={d.id} className="doc-card" data-testid="doc-card">
                    <p className="eyebrow">
                      {d.kind.toUpperCase()} &middot; {d.source}
                    </p>
                    <h3>{d.title}</h3>
                    <p className="muted small">
                      {d.chunks.length} chunk{d.chunks.length === 1 ? "" : "s"} &middot; {d.text.length.toLocaleString("en-US")} characters
                      {d.pageStarts ? ` \u00b7 ${d.pageStarts.length} pages` : ""}
                    </p>
                    <p className="preview">{d.text.replace(/^#{1,6}[ \t]+/gm, "").replace(/\s+/g, " ").slice(0, 150)}&hellip;</p>
                    <div className="tag-row">
                      {d.tags.map((t) => (
                        <span key={t} className="tag static">
                          {t}
                        </span>
                      ))}
                    </div>
                    <div className="row">
                      <button className="btn small primary-ghost" onClick={() => openSource(d.id, 0, "document")}>
                        Open
                      </button>
                      <button className="btn small danger-ghost" onClick={() => setRemoving(d.id)} aria-label={`Remove ${d.title}`}>
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notice && (
            <div className="toast" role="status" data-testid="toast">
              {notice}
              <button className="icon-btn" onClick={() => setNotice(null)} aria-label="Dismiss message">
                &times;
              </button>
            </div>
          )}
        </main>

        {readerDoc && reader && (
          <Reader
            key={readerDoc.id}
            doc={readerDoc}
            chunkIndex={reader.chunkIndex}
            mode={reader.mode}
            stems={response?.stems ?? new Set<string>()}
            onMode={(mode) => setReader({ ...reader, mode })}
            onChunk={(chunkIndex) => setReader({ ...reader, chunkIndex })}
            onClose={() => setReader(null)}
            onRemove={() => setRemoving(readerDoc.id)}
            onSaveTags={(t) => void saveTags(readerDoc.id, t)}
            onNotify={setNotice}
          />
        )}
      </div>

      {removingDoc && (
        <ConfirmRemoveDialog
          title={removingDoc.title}
          chunks={removingDoc.chunks.length}
          onCancel={() => setRemoving(null)}
          onConfirm={() => void confirmRemove()}
        />
      )}
      {noteOpen && <NoteDialog defaultTags={uploadTags} onCancel={() => setNoteOpen(false)} onSave={(n) => void handleNote(n)} />}
      {pendingImport && importPreview && (
        <ConfirmImportDialog
          fileName={pendingImport.fileName}
          total={importPreview.total}
          fresh={importPreview.fresh}
          existing={importPreview.existing}
          currentCount={docs.length}
          rebuilt={pendingImport.parsed.rebuilt}
          onCancel={() => setPendingImport(null)}
          onMerge={() => void applyImport("merge")}
          onReplace={() => void applyImport("replace")}
        />
      )}
    </div>
  );
}

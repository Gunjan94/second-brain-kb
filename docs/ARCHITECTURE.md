# Architecture

Marginalia is a static single-page app (React, TypeScript, Vite). Everything runs in the browser. There is no server component.

## Data model

```
DocumentRecord
  id            "doc-" + 53-bit hash of the normalised text (same text, same id)
  title, source, kind (txt | md | pdf | docx | note), tags[], addedAt
  text          normalised full text (LF line endings, NULs removed, trailing spaces stripped, trimmed)
  pageStarts[]  PDF only: character offset where each page begins
  chunks[]      Chunk { id, index, start, end, text, heading?, pageStart?, pageEnd? }
```

Invariants: `chunk.text === document.text.slice(chunk.start, chunk.end)`; chunks are ordered, non-overlapping and numbered 0..n-1; nothing but whitespace lies between them. Citations, snippets, highlights and the reader all depend on these. The JSON importer and the IndexedDB loader check all of them, and rebuild the chunks of any document that fails.

Character offsets are into this normalised copy, not into the original file. For PDFs the text is what pdf.js reconstructs.

## Pipeline

1. **Extract** (`lib/extract.ts`). TXT and MD via `File.text()`. PDF via `pdfjs-dist`, one text string per page (the worker is bundled from `node_modules`, not a CDN). DOCX via `mammoth.extractRawText`. Files over 25 MB are rejected. PDFs with no text layer are rejected (no OCR).
2. **Normalise and create** (`lib/library.ts`). Clean text, hash it for the id, normalise tags, build chunks. Identical text is a duplicate and is skipped on ingest and on merge.
3. **Chunk** (`lib/chunk.ts`). Split on blank lines. A paragraph longer than the 1,200 character ceiling is split on sentences (`.`, `!` or `?` followed by whitespace, or a newline, so `e.g.`, `3.5` and `example.com` do not end one), then on whitespace. The split is total: the pieces cover the paragraph. Units are packed greedily until the next unit would exceed the 800 character target. Each chunk records the nearest preceding Markdown heading and, for PDFs, its page range via binary search over `pageStarts`.
4. **Index** (`lib/search.ts`). On every library change the app rebuilds an in-memory index: per chunk a term-frequency map and length, plus corpus document frequencies and average length. Nothing derived is persisted, which keeps stored data small and avoids stale-index bugs.
5. **Search**. The query is tokenised the same way as the corpus. Stopwords are never indexed, so they are dropped from the query. A query of only stopwords has no terms, and the UI says "Only common words: add a content word". Each chunk is scored with BM25:

   `score = sum over query terms of idf(t) * f * (k1 + 1) / (f + k1 * (1 - b + b * len / avgLen))`, with `idf = ln(1 + (N - df + 0.5) / (df + 0.5))`, `k1 = 1.5`, `b = 0.75`.

   Ties break by document id, then chunk index, so results are deterministic. Snippets and citations are built for the first 50 results only; the response also carries the total, and the UI shows "N more". Tag filters restrict which documents can appear but do not change idf statistics.
6. **Present**. Snippets are a 280 character window chosen by distinct query terms, then hit count. Highlights come from re-tokenising the displayed text and marking tokens whose stem is a query stem. The excerpt panel picks the best-scoring sentence (preferring body text over headings) from each of the top three chunks and prints it verbatim with its citation.

## Tokenizer

Unicode letters and digits, with internal apostrophes. Lower-cased and diacritics removed for matching, with offsets kept relative to the original text. A small English stopword list, also applied to apostrophe forms (`it's`, `that's`). A light suffix stripper handles plurals (`-ies`, `-es`, `-s`), `-ing` and `-ed`, with undoubling (`running` becomes `run`). It is deliberately simple and deterministic; see LIMITATIONS.

## Persistence

- `lib/store.ts`: IndexedDB database `second-brain-kb`, object store `documents`, one record per document (including chunks). Operations: `loadAll`, `putMany`, `remove`, `replaceAll` (single transaction). `loadAll` validates every record with the same checks as the JSON importer, rebuilds damaged chunks, drops records with no readable text and repeated text, and calls a record with no title "Untitled", and returns the counts. When anything was repaired the app shows a notice and rewrites the store with the repaired library.
- Failures (quota, blocked storage, private mode) surface as a persistent banner telling the user the library is only in memory and to save JSON now.
- `lib/storage.ts` reads `navigator.storage.estimate()` and `persisted()` for the storage panel and can call `persist()` on request.
- **Library JSON** (`format: "second-brain-kb.library"`, `version: 1`) contains documents with chunks. Import validates the format and version, recomputes ids from text, and rebuilds any document whose chunks do not match its text.

## Reports

`lib/report.ts` produces standalone HTML strings with inline CSS, no scripts, no external references, and every dynamic value escaped. The search report includes the query, filters, excerpts, ranked passages with citations and BM25 scores. The library export is a read-only snapshot with a table of contents.

## UI

Three zones: a shelf (add, tags, storage), the reading room (search, excerpts, results or document cards) and a reader drawer. Warm paper palette with indigo accents and system serif fonts. No web fonts are loaded. State lives in React; the reader and dialogs are small components with no UI library.

## Testing

- Vitest: tokenizer and stemmer, chunk invariants, BM25 ranking against a hand-computed score, snippets and excerpts, citations and context windows, IndexedDB store (via `fake-indexeddb`) including damaged records, JSON round-trip and validation, HTML reports including escaping.
- Playwright (Chromium): see the README. Fixtures (PDF, DOCX) are generated in `e2e/fixtures.ts`. The tests also assert that no request leaves the app's own origin.

## Not built: hosted retrieval

Nothing here uses AWS or any hosted service. A semantic or hosted retrieval backend would send the user's text off the device, so it would have to be opt-in and clearly labelled, and it would need its own design and security review.

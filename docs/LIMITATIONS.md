# Limitations

## Search quality

- **Keyword matching only.** BM25 ranks passages by the words you type. It does not understand meaning, so "car" will not find "automobile", and there is no synonym handling, typo tolerance or prefix matching.
- **Light stemming.** Plurals, `-ing` and `-ed` are folded together, but the stemmer is not Porter or Snowball. Some variants stay apart (`stored` becomes `stor` but `store` stays `store`), and some unrelated words collide (`news` and `new` are the same term). English only; other languages are tokenised on letters but not stemmed or stopworded properly. Chinese, Japanese and Korean text is not segmented into words (a run of characters is one token), and `ß` is not folded to `ss`.
- **Common words are not searchable.** Words on the stoplist (`the`, `of`, `to`, `it's`) are never indexed, so a query made only of them finds nothing.
- **No phrase, boolean or field queries.** Quotes, `AND`/`OR`, and `tag:` syntax are not supported. Word order and proximity are not scored (the snippet picker does favour clusters of hits).
- **Chunk-level scoring.** A passage split across a chunk boundary can rank lower than its content deserves. Chunks do not overlap.
- **Excerpts are not answers.** The excerpt panel picks one sentence per top chunk by term overlap. It can pick a sentence that is relevant by words but not by meaning. Nothing is summarised or generated.

## Citations

- **Character offsets refer to Marginalia's normalised copy of the text** (LF line endings, trailing spaces removed, trimmed), not to the original file. A quoted passage may not be found at the same offset in your own file. For PDFs the offsets refer to the text pdf.js reconstructs (spaces inserted between text items, whitespace collapsed). DOCX offsets follow the same rule.
- The search shows the first 50 results. The total is reported, but passages past 50 are only reachable by narrowing the query or a tag filter.

## Extraction

- **PDF**: text layer only. Scanned PDFs have no text and are rejected (no OCR). Multi-column layouts, tables, footnotes and headers may be read in an odd order or merged. Page numbers are PDF page indexes, not printed page labels.
- **DOCX**: raw text only. Headings, tables, comments, footnotes and tracked changes are not preserved. Legacy `.doc` is not supported.
- **Markdown**: headings are detected for citations, but Markdown syntax is shown as written, not rendered.
- Files over 25 MB are refused. Large PDFs are read page by page in the browser and can take several seconds.

## Storage and scale

- Data lives in the browser's IndexedDB for one origin. A different browser, profile, device, or a private window starts empty. **Clearing site data deletes the library.** Save a JSON backup regularly.
- The browser decides the quota and may evict data unless persistence is granted (the app can ask, the browser may decline). Safari can clear script-writable storage after a period of non-use.
- The app stores each chunk's text in addition to the full document text, so stored size is roughly twice the text size.
- The search index is rebuilt in memory on every library change. This is comfortable for a few thousand pages of notes and slows down beyond roughly 50 million characters. There is no incremental indexing and no Web Worker for indexing.
- No sync, no multi-tab coordination (two open tabs can overwrite each other's changes), no versioning of edited notes, and no editing of document text after import (tags can be edited).
- The duplicate check is by hash of normalised text. Two files with identical text but different names count as one document.

## Security and privacy

- Nothing is encrypted at rest beyond what the browser and operating system provide. Anyone with access to your browser profile can read the library.
- Exported JSON and HTML files are plain text. Treat them like the original notes.
- The hash used for ids is a fast non-cryptographic hash. It is not suitable for integrity or security purposes.

## Not built

- Embeddings, vector search, or any hosted service.
- Accounts, sharing, mobile apps, browser extensions, web clipping, OCR, or automatic tagging.
- Accessibility testing beyond semantic markup, labelled controls, focus styles and keyboard-closable dialogs. No screen reader audit has been done.
- Browser coverage: the automated tests run in Chromium only.

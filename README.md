# Marginalia: a local second-brain knowledge base

A personal library that runs entirely in your browser. Drop in TXT, Markdown, PDF or Word notes, and Marginalia splits them into passages, indexes them locally, and searches them with **BM25 keyword ranking**, highlighted snippets and **exact source citations**. Your text is stored in this browser's IndexedDB and never uploaded.

This is a keyword search tool. It is **not** semantic search, not RAG and not an AI assistant. The "Passages worth quoting" panel copies sentences verbatim from your top-ranked passages and is labelled as excerpts, not a generated answer.

![Search results with excerpts](docs/screenshots/03-search-results.png)

## Features

- **Ingest** multiple TXT, MD, PDF (PDF.js) and DOCX (Mammoth) files at once, or type a note. Extraction happens in the page. There are no runtime network calls (the browser tests assert this).
- **Chunking** on paragraph, then sentence, then whitespace boundaries (target 800 characters, max 1,200). Chunk text is always `document.text.slice(start, end)`, and every non-whitespace character of the text lands in some chunk.
- **Ranked search**: tokenizer, light suffix stemmer and stopword list, then BM25 (k1 = 1.5, b = 0.75). Results show a score, the matched query words and a highlighted snippet around the densest cluster of hits. The first 50 results are shown with the total and a "N more" line. A query made only of common words (`to be or not to be`) asks for a content word instead of searching.
- **Citations**: title, source file, PDF page or page range, Markdown heading, chunk number and character range. Character offsets are into Marginalia's normalised copy of the text (LF line endings, trailing spaces removed, trimmed), not the original file. For PDFs they refer to the text pdf.js reconstructs. A reader panel opens the source with the cited chunk, its neighbouring chunks, and a whole-document view.
- **Tags**: tag on upload, edit later, filter the library and search (a document must carry all selected tags).
- **Removal** of a document asks for confirmation first.
- **Export and import**: save the whole library as JSON and load it back (merge or replace), download a search report as standalone HTML, or export the library as a read-only HTML page. Reports contain no scripts.
- **Honest storage panel**: library size, what the browser reports for quota and persistence, and the limits that matter (clearing site data deletes the library).
- **Sample library**: six short original notes, loaded with one click.

| Library | Search + excerpts | Source reader (PDF page citation) |
| --- | --- | --- |
| ![Library](docs/screenshots/02-library.png) | ![Results](docs/screenshots/03-search-results.png) | ![Reader](docs/screenshots/05-pdf-citation.png) |

More captures are in [docs/screenshots](docs/screenshots): empty shelf, reader, and a 390 px mobile layout.

## Run it

Requires Node 20 or newer.

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build        # type-check and production build into dist/
npm run preview      # serve dist/ on 127.0.0.1
```

## Tests

```bash
npm run lint         # tsc --noEmit
npm test             # Vitest unit tests (tokenizer, chunking, ranking, citations, persistence, reports)
npx playwright install chromium   # first time only
npm run test:e2e     # Playwright browser tests
npm run check        # all of the above plus the build
npm run screenshots  # regenerate docs/screenshots
```

Unit tests use `fake-indexeddb` for the persistence layer. Browser tests generate their TXT, PDF and DOCX fixtures at run time (`e2e/fixtures.ts`), so no binary files are checked in.

Browser tests run against the production build (`npm run build`, then `vite preview` on port 5175) and fail on any request outside the page's own origin or any Content-Security-Policy violation. They cover: ingesting TXT, PDF and DOCX, searching each, opening a PDF source with a page citation; the sample library with tag filtering, highlighted results and confirmed removal; exporting a search report, library HTML and library JSON, then importing the JSON (including a repeat merge and a bad file); the common-words message; the 50-result cap; and repairing damaged IndexedDB records on load.

## Project layout

```
src/lib/        tokenize, chunk, search (BM25), citation, library (JSON), report, store (IndexedDB), extract, sample
src/components/ Shelf, Results, Reader, Dialogs
tests/          Vitest unit tests
e2e/            Playwright tests, generated fixtures, screenshot script
docs/           ARCHITECTURE.md, LIMITATIONS.md, screenshots
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): data model, pipeline, ranking and persistence.
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md): what this app does not do.

## Privacy

No analytics, fonts, CDNs or API calls. PDF.js and its worker, Mammoth and all fonts (system fonts only) ship from the same origin, and a Content-Security-Policy meta tag in `index.html` restricts the page to that origin. Data lives in IndexedDB under the site's origin.

## License

MIT, see [LICENSE](LICENSE). The sample notes are original text written for this project.

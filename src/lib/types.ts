export type DocKind = "txt" | "md" | "pdf" | "docx" | "note" | "sample";

export interface Chunk {
  id: string;
  /** Zero-based position of the chunk inside its document. */
  index: number;
  /** Character offsets into `DocumentRecord.text` (end exclusive). */
  start: number;
  end: number;
  text: string;
  /** Nearest preceding Markdown heading, when the source has one. */
  heading?: string;
  /** One-based PDF page range, when the source is a PDF. */
  pageStart?: number;
  pageEnd?: number;
  /** Non-stopword tokens, used as the BM25 length. */
  tokenCount: number;
}

export interface DocumentRecord {
  id: string;
  title: string;
  /** File name, "sample library", or "typed note". */
  source: string;
  kind: DocKind;
  tags: string[];
  addedAt: string;
  contentHash: string;
  text: string;
  /** For PDFs: character offset at which each page starts (index 0 = page 1). */
  pageStarts?: number[];
  chunks: Chunk[];
}

export const LIBRARY_FORMAT = "second-brain-kb.library";
export const LIBRARY_VERSION = 1;

export interface LibraryFile {
  format: typeof LIBRARY_FORMAT;
  version: number;
  exportedAt: string;
  documents: DocumentRecord[];
}

import { chunkText, DEFAULT_CHUNK_OPTIONS, type ChunkOptions } from "./chunk";
import { hashText } from "./hash";
import {
  LIBRARY_FORMAT,
  LIBRARY_VERSION,
  type Chunk,
  type DocKind,
  type DocumentRecord,
  type LibraryFile,
} from "./types";

export const MIN_TEXT_CHARS = 20;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const WARN_LIBRARY_CHARS = 50_000_000;

export class LibraryError extends Error {}

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, "-").replace(/^#+/, "").slice(0, 32);
}

export function parseTags(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[,;\n]/);
  const seen = new Set<string>();
  for (const part of parts) {
    const tag = normalizeTag(part);
    if (tag) seen.add(tag);
  }
  return [...seen].sort();
}

export interface NewDocumentInput {
  title: string;
  source: string;
  kind: DocKind;
  text: string;
  tags?: string[];
  /** One entry per PDF page; joined with a blank line, and page starts are recorded. */
  pages?: string[];
  now?: string;
  chunkOptions?: ChunkOptions;
}

export function createDocument(input: NewDocumentInput): DocumentRecord {
  let text: string;
  let pageStarts: number[] | undefined;
  if (input.pages) {
    const parts: string[] = [];
    pageStarts = [];
    let offset = 0;
    for (const page of input.pages) {
      const cleaned = normalizeText(page);
      pageStarts.push(offset);
      parts.push(cleaned);
      offset += cleaned.length + 2;
    }
    text = parts.join("\n\n");
  } else {
    text = normalizeText(input.text);
  }
  if (text.length < MIN_TEXT_CHARS) {
    throw new LibraryError("There is not enough readable text in this document to index.");
  }
  const contentHash = hashText(text);
  const id = `doc-${contentHash}`;
  const title = input.title.trim() || input.source || "Untitled";
  return {
    id,
    title,
    source: input.source,
    kind: input.kind,
    tags: parseTags(input.tags ?? []),
    addedAt: input.now ?? new Date().toISOString(),
    contentHash,
    text,
    pageStarts,
    chunks: chunkText(text, id, input.chunkOptions ?? DEFAULT_CHUNK_OPTIONS, pageStarts),
  };
}

export function allTags(docs: readonly DocumentRecord[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const d of docs) for (const t of d.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag));
}

/** Documents carrying ALL of the selected tags. No selection means no filtering. */
export function filterByTags(docs: readonly DocumentRecord[], selected: readonly string[]): DocumentRecord[] {
  if (selected.length === 0) return [...docs];
  return docs.filter((d) => selected.every((t) => d.tags.includes(t)));
}

export function libraryStats(docs: readonly DocumentRecord[]) {
  let chunks = 0;
  let chars = 0;
  let storedChars = 0;
  for (const d of docs) {
    chunks += d.chunks.length;
    chars += d.text.length;
    storedChars += d.text.length + d.chunks.reduce((n, c) => n + c.text.length, 0);
  }
  return { documents: docs.length, chunks, chars, storedChars };
}

/** Add `incoming` documents, skipping any whose id (content hash) already exists. */
export function mergeDocuments(existing: readonly DocumentRecord[], incoming: readonly DocumentRecord[]) {
  const byId = new Map(existing.map((d) => [d.id, d]));
  const added: DocumentRecord[] = [];
  const duplicates: DocumentRecord[] = [];
  for (const d of incoming) {
    if (byId.has(d.id)) {
      duplicates.push(d);
    } else {
      byId.set(d.id, d);
      added.push(d);
    }
  }
  return { documents: [...byId.values()], added, duplicates };
}

export function serializeLibrary(docs: readonly DocumentRecord[], now: string = new Date().toISOString()): string {
  const file: LibraryFile = { format: LIBRARY_FORMAT, version: LIBRARY_VERSION, exportedAt: now, documents: [...docs] };
  return JSON.stringify(file, null, 2);
}

function isChunkValid(docId: string, text: string, c: Chunk, position: number): boolean {
  return (
    typeof c === "object" &&
    c !== null &&
    c.index === position &&
    c.id === `${docId}#${position}` &&
    Number.isInteger(c.start) &&
    Number.isInteger(c.end) &&
    c.start >= 0 &&
    c.end <= text.length &&
    c.start < c.end &&
    typeof c.text === "string" &&
    c.text === text.slice(c.start, c.end) &&
    (c.heading === undefined || typeof c.heading === "string") &&
    (c.pageStart === undefined || Number.isInteger(c.pageStart)) &&
    (c.pageEnd === undefined || Number.isInteger(c.pageEnd))
  );
}

/** Chunks must be well formed, in order, non-overlapping, and leave out nothing but whitespace. */
function areChunksValid(docId: string, text: string, chunks: unknown): chunks is Chunk[] {
  if (!Array.isArray(chunks) || chunks.length === 0) return false;
  let previousEnd = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const c = chunks[i] as Chunk;
    if (!isChunkValid(docId, text, c, i) || c.start < previousEnd || /\S/.test(text.slice(previousEnd, c.start))) return false;
    previousEnd = c.end;
  }
  return !/\S/.test(text.slice(previousEnd));
}

export interface ParsedLibrary {
  documents: DocumentRecord[];
  /** Documents whose stored chunks were missing or did not match their text, and were rebuilt. */
  rebuilt: number;
}

/**
 * Turn an untrusted record (an import file entry or an IndexedDB row) into a document the app can rely on.
 * The id and chunks are recomputed from the text when they do not check out. Returns null without text and title.
 */
function sanitizeDocument(raw: unknown): { document: DocumentRecord; rebuilt: boolean } | null {
  const d = raw as Partial<DocumentRecord> | null;
  if (typeof d !== "object" || d === null || typeof d.text !== "string" || d.text.trim() === "") return null;
  const text = d.text;
  const contentHash = hashText(text);
  const id = `doc-${contentHash}`;
  const pageStarts = Array.isArray(d.pageStarts) && d.pageStarts.every((n) => Number.isInteger(n)) ? d.pageStarts : undefined;
  const storedOk = d.id === id && areChunksValid(id, text, d.chunks);
  const chunks = storedOk ? (d.chunks as Chunk[]) : chunkText(text, id, DEFAULT_CHUNK_OPTIONS, pageStarts);
  return {
    rebuilt: !storedOk,
    document: {
      id,
      title: (typeof d.title === "string" && d.title.trim()) || "Untitled",
      source: typeof d.source === "string" ? d.source : "imported",
      kind: (["txt", "md", "pdf", "docx", "note", "sample"] as const).includes(d.kind as DocKind) ? (d.kind as DocKind) : "txt",
      tags: parseTags(Array.isArray(d.tags) ? d.tags.map(String) : []),
      addedAt: typeof d.addedAt === "string" ? d.addedAt : new Date().toISOString(),
      contentHash,
      text,
      pageStarts,
      chunks,
    },
  };
}

export function parseLibrary(json: string): ParsedLibrary {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new LibraryError("That file is not valid JSON.");
  }
  const file = data as Partial<LibraryFile> | null;
  if (!file || file.format !== LIBRARY_FORMAT) {
    throw new LibraryError("That file is not a Second Brain KB library export.");
  }
  if (typeof file.version !== "number" || file.version > LIBRARY_VERSION) {
    throw new LibraryError(`Unsupported library version ${String(file.version)}. This app reads version ${LIBRARY_VERSION}.`);
  }
  if (!Array.isArray(file.documents)) throw new LibraryError("The library file has no documents list.");

  const documents: DocumentRecord[] = [];
  let rebuilt = 0;
  file.documents.forEach((raw, i) => {
    const s = sanitizeDocument(raw);
    if (!s) throw new LibraryError(`Document ${i + 1} is missing its title or text.`);
    if (s.rebuilt) rebuilt += 1;
    documents.push(s.document);
  });
  return { documents, rebuilt };
}

export interface LoadedLibrary extends ParsedLibrary {
  /** Stored records that were unusable (no text or title) or repeated another record's text. */
  dropped: number;
}

/** Validate the rows read from IndexedDB, so a damaged record cannot crash the app. */
export function sanitizeStoredDocuments(records: readonly unknown[]): LoadedLibrary {
  const byId = new Map<string, DocumentRecord>();
  let rebuilt = 0;
  let dropped = 0;
  for (const raw of records) {
    const s = sanitizeDocument(raw);
    if (!s || byId.has(s.document.id)) {
      dropped += 1;
    } else {
      byId.set(s.document.id, s.document);
      if (s.rebuilt) rebuilt += 1;
    }
  }
  const documents = [...byId.values()].sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id));
  return { documents, rebuilt, dropped };
}

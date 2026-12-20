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

function isChunkValid(text: string, c: Chunk): boolean {
  return (
    typeof c?.id === "string" &&
    Number.isInteger(c.start) &&
    Number.isInteger(c.end) &&
    c.start >= 0 &&
    c.end <= text.length &&
    c.start < c.end &&
    typeof c.text === "string" &&
    c.text === text.slice(c.start, c.end)
  );
}

export interface ParsedLibrary {
  documents: DocumentRecord[];
  /** Documents whose stored chunks did not match their text and were rebuilt. */
  rebuilt: number;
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
    const d = raw as Partial<DocumentRecord>;
    if (!d || typeof d.text !== "string" || typeof d.title !== "string") {
      throw new LibraryError(`Document ${i + 1} is missing its title or text.`);
    }
    const text = d.text;
    const contentHash = hashText(text);
    const id = `doc-${contentHash}`;
    const pageStarts = Array.isArray(d.pageStarts) && d.pageStarts.every((n) => Number.isInteger(n)) ? d.pageStarts : undefined;
    const storedOk =
      Array.isArray(d.chunks) && d.chunks.length > 0 && d.id === id && d.chunks.every((c) => isChunkValid(text, c));
    const chunks = storedOk ? (d.chunks as Chunk[]) : chunkText(text, id, DEFAULT_CHUNK_OPTIONS, pageStarts);
    if (!storedOk) rebuilt += 1;
    documents.push({
      id,
      title: d.title.trim() || "Untitled",
      source: typeof d.source === "string" ? d.source : "imported",
      kind: (["txt", "md", "pdf", "docx", "note", "sample"] as const).includes(d.kind as DocKind) ? (d.kind as DocKind) : "txt",
      tags: parseTags(Array.isArray(d.tags) ? d.tags.map(String) : []),
      addedAt: typeof d.addedAt === "string" ? d.addedAt : new Date().toISOString(),
      contentHash,
      text,
      pageStarts,
      chunks,
    });
  });
  return { documents, rebuilt };
}

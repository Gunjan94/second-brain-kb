import type { Chunk, DocumentRecord } from "./types";

export interface CitationParts {
  title: string;
  source: string;
  page?: string;
  heading?: string;
  chunk: string;
  chars: string;
}

const fmt = (n: number) => n.toLocaleString("en-US");

export function citationParts(doc: DocumentRecord, chunk: Chunk): CitationParts {
  const parts: CitationParts = {
    title: doc.title,
    source: doc.source,
    chunk: `chunk ${chunk.index + 1} of ${doc.chunks.length}`,
    chars: `chars ${fmt(chunk.start)}\u2013${fmt(chunk.end)}`,
  };
  if (chunk.pageStart !== undefined) {
    parts.page =
      chunk.pageEnd !== undefined && chunk.pageEnd !== chunk.pageStart
        ? `pp. ${chunk.pageStart}\u2013${chunk.pageEnd}`
        : `p. ${chunk.pageStart}`;
  }
  if (chunk.heading) parts.heading = `\u00a7 ${chunk.heading}`;
  return parts;
}

/** Single-line citation, e.g. `Notes on Reading (reading.pdf) \u00b7 p. 2 \u00b7 chunk 3 of 7 \u00b7 chars 1,204\u20132,010`. */
export function formatCitation(doc: DocumentRecord, chunk: Chunk): string {
  const p = citationParts(doc, chunk);
  const head = p.source && p.source !== p.title ? `${p.title} (${p.source})` : p.title;
  return [head, p.page, p.heading, p.chunk, p.chars].filter(Boolean).join(" \u00b7 ");
}

export interface ChunkContext {
  /** Absolute character range of the slice to display. */
  start: number;
  end: number;
  text: string;
  /** The cited chunk, in absolute offsets. */
  focus: { start: number; end: number };
  hasBefore: boolean;
  hasAfter: boolean;
}

/** The cited chunk plus `radius` neighbouring chunks on each side, sliced from the stored document text. */
export function getContext(doc: DocumentRecord, chunkIndex: number, radius = 1): ChunkContext {
  const idx = Math.min(Math.max(chunkIndex, 0), doc.chunks.length - 1);
  const first = Math.max(0, idx - radius);
  const last = Math.min(doc.chunks.length - 1, idx + radius);
  const start = doc.chunks[first].start;
  const end = doc.chunks[last].end;
  const focus = doc.chunks[idx];
  return {
    start,
    end,
    text: doc.text.slice(start, end),
    focus: { start: focus.start, end: focus.end },
    hasBefore: first > 0,
    hasAfter: last < doc.chunks.length - 1,
  };
}

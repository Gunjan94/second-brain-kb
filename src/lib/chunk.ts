import { indexTerms } from "./tokenize";
import type { Chunk } from "./types";

export interface ChunkOptions {
  /** Preferred chunk size in characters. A chunk closes once adding the next unit would exceed this. */
  target: number;
  /** Hard ceiling: units longer than this are split on sentences, then on whitespace. */
  max: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = { target: 800, max: 1200 };

interface Span {
  start: number;
  end: number;
}

function trimSpan(text: string, start: number, end: number): Span | null {
  while (start < end && /\s/.test(text[start])) start += 1;
  while (end > start && /\s/.test(text[end - 1])) end -= 1;
  return end > start ? { start, end } : null;
}

/** Paragraph spans (split on blank lines), whitespace-trimmed. */
function paragraphSpans(text: string): Span[] {
  const spans: Span[] = [];
  let from = 0;
  const push = (start: number, end: number) => {
    const s = trimSpan(text, start, end);
    if (s) spans.push(s);
  };
  for (const match of text.matchAll(/\n[ \t]*\n+/g)) {
    push(from, match.index ?? 0);
    from = (match.index ?? 0) + match[0].length;
  }
  push(from, text.length);
  return spans;
}

/**
 * Sentence-ish spans inside `span`. Exported for the extractive excerpt picker.
 * A sentence ends at `.`, `!` or `?` followed by whitespace, or at a newline. The spans are
 * contiguous, so every non-whitespace character of `span` lands in exactly one of them.
 */
export function sentenceSpans(text: string, span: Span): Span[] {
  const out: Span[] = [];
  const push = (start: number, end: number) => {
    const s = trimSpan(text, start, end);
    if (s) out.push(s);
  };
  const slice = text.slice(span.start, span.end);
  let from = 0;
  for (const m of slice.matchAll(/[.!?]+\s+|\n\s*/g)) {
    const end = (m.index ?? 0) + m[0].length;
    push(span.start + from, span.start + end);
    from = end;
  }
  push(span.start + from, span.end);
  return out.length > 0 ? out : [span];
}

function hardSplit(text: string, span: Span, max: number): Span[] {
  const out: Span[] = [];
  let start = span.start;
  while (span.end - start > max) {
    let cut = start + max;
    const space = text.lastIndexOf(" ", cut);
    if (space > start + max / 2) cut = space;
    out.push({ start, end: cut });
    start = cut;
    while (start < span.end && /\s/.test(text[start])) start += 1;
  }
  if (start < span.end) out.push({ start, end: span.end });
  return out;
}

function units(text: string, max: number): Span[] {
  const out: Span[] = [];
  for (const p of paragraphSpans(text)) {
    if (p.end - p.start <= max) {
      out.push(p);
      continue;
    }
    for (const s of sentenceSpans(text, p)) {
      if (s.end - s.start <= max) out.push(s);
      else out.push(...hardSplit(text, s, max));
    }
  }
  return out;
}

/** Heading lines, as `{offset, title}`, for Markdown-style sources. */
export function findHeadings(text: string): Array<{ offset: number; title: string }> {
  const headings: Array<{ offset: number; title: string }> = [];
  for (const m of text.matchAll(/^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm)) {
    headings.push({ offset: m.index ?? 0, title: m[1].trim() });
  }
  return headings;
}

/** One-based page number containing `offset`, given page start offsets. */
export function pageForOffset(pageStarts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = pageStarts.length - 1;
  let answer = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pageStarts[mid] <= offset) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer + 1;
}

/**
 * Split `text` into contiguous, non-overlapping chunks. Every chunk satisfies
 * `chunk.text === text.slice(chunk.start, chunk.end)`, which is what makes citations exact.
 */
export function chunkText(
  text: string,
  docId: string,
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
  pageStarts?: readonly number[],
): Chunk[] {
  const spans: Span[] = [];
  let current: Span | null = null;
  for (const u of units(text, options.max)) {
    if (current && u.end - current.start > options.target) {
      spans.push(current);
      current = { ...u };
    } else if (current) {
      current.end = u.end;
    } else {
      current = { ...u };
    }
  }
  if (current) spans.push(current);

  const headings = findHeadings(text);
  let h = -1;
  return spans.map((span, index) => {
    while (h + 1 < headings.length && headings[h + 1].offset <= span.start) h += 1;
    const body = text.slice(span.start, span.end);
    const chunk: Chunk = {
      id: `${docId}#${index}`,
      index,
      start: span.start,
      end: span.end,
      text: body,
      tokenCount: indexTerms(body).length,
    };
    if (h >= 0) chunk.heading = headings[h].title;
    if (pageStarts && pageStarts.length > 0) {
      chunk.pageStart = pageForOffset(pageStarts, span.start);
      chunk.pageEnd = pageForOffset(pageStarts, Math.max(span.start, span.end - 1));
    }
    return chunk;
  });
}

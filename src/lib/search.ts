import { sentenceSpans } from "./chunk";
import { formatCitation } from "./citation";
import { findHits, indexTerms, parseQuery, tokenize, type QueryTerm } from "./tokenize";
import type { DocumentRecord } from "./types";

export const BM25_K1 = 1.5;
export const BM25_B = 0.75;
/** Snippets and citations are built for this many top results; the rest are only counted. */
export const RESULT_LIMIT = 50;

interface IndexEntry {
  docId: string;
  chunkIndex: number;
  length: number;
  tf: Map<string, number>;
}

export interface SearchIndex {
  entries: IndexEntry[];
  df: Map<string, number>;
  avgLength: number;
  docs: Map<string, DocumentRecord>;
}

export function buildIndex(docs: readonly DocumentRecord[]): SearchIndex {
  const entries: IndexEntry[] = [];
  const df = new Map<string, number>();
  let total = 0;
  for (const doc of docs) {
    for (const chunk of doc.chunks) {
      const tf = new Map<string, number>();
      const terms = indexTerms(chunk.text);
      for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
      entries.push({ docId: doc.id, chunkIndex: chunk.index, length: terms.length, tf });
      total += terms.length;
    }
  }
  return {
    entries,
    df,
    avgLength: entries.length > 0 ? total / entries.length : 0,
    docs: new Map(docs.map((d) => [d.id, d])),
  };
}

export function idf(n: number, df: number): number {
  return Math.log(1 + (n - df + 0.5) / (df + 0.5));
}

export interface Segment {
  text: string;
  hit: boolean;
  focus: boolean;
}

/**
 * Cut `text` into runs that are (a) a query-term hit or not and (b) inside the focus range or not.
 * `focus` is relative to `text`.
 */
export function segmentText(text: string, stems: ReadonlySet<string>, focus?: { start: number; end: number }): Segment[] {
  const hits = findHits(text, stems);
  const cuts = new Set<number>([0, text.length]);
  for (const h of hits) {
    cuts.add(h.start);
    cuts.add(h.end);
  }
  if (focus) {
    cuts.add(Math.min(Math.max(focus.start, 0), text.length));
    cuts.add(Math.min(Math.max(focus.end, 0), text.length));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const segments: Segment[] = [];
  let hi = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (a === b) continue;
    while (hi < hits.length && hits[hi].end <= a) hi += 1;
    const hit = hi < hits.length && hits[hi].start <= a && hits[hi].end >= b;
    const inFocus = focus ? a >= focus.start && b <= focus.end : false;
    segments.push({ text: text.slice(a, b), hit, focus: inFocus });
  }
  return segments;
}

export interface Snippet {
  segments: Segment[];
  /** Character range inside the document. */
  start: number;
  end: number;
  leading: boolean;
  trailing: boolean;
}

export function makeSnippet(chunkText: string, chunkStart: number, stems: ReadonlySet<string>, width = 280): Snippet {
  const hits = findHits(chunkText, stems);
  let from = 0;
  if (hits.length > 0 && chunkText.length > width) {
    let best = -1;
    let bestDistinct = -1;
    for (let i = 0; i < hits.length; i += 1) {
      const windowStart = Math.max(0, hits[i].start - 50);
      const distinct = new Set<string>();
      let count = 0;
      for (let j = i; j < hits.length && hits[j].end <= windowStart + width; j += 1) {
        distinct.add(hits[j].stem);
        count += 1;
      }
      const score = distinct.size * 1000 + count;
      if (score > best) {
        best = score;
        bestDistinct = i;
      }
    }
    from = Math.max(0, hits[bestDistinct].start - 50);
  }
  let to = Math.min(chunkText.length, from + width);
  if (from > 0) {
    const space = chunkText.indexOf(" ", from);
    if (space !== -1 && space < from + 30) from = space + 1;
  }
  if (to < chunkText.length) {
    const space = chunkText.lastIndexOf(" ", to);
    if (space > from + width / 2) to = space;
  }
  const text = chunkText.slice(from, to);
  return {
    segments: segmentText(text, stems),
    start: chunkStart + from,
    end: chunkStart + to,
    leading: from > 0,
    trailing: to < chunkText.length,
  };
}

export interface SearchResult {
  rank: number;
  score: number;
  docId: string;
  chunkIndex: number;
  chunkId: string;
  /** Query words (as typed) that occur in this chunk. */
  matched: string[];
  snippet: Snippet;
  citation: string;
}

export interface SearchResponse {
  query: string;
  terms: QueryTerm[];
  /** Query words that appear nowhere in the library. */
  missing: string[];
  /** The query has words, but all of them are stopwords, so nothing can be searched. */
  commonWordsOnly: boolean;
  /** The top `RESULT_LIMIT` results (or `options.limit`). */
  results: SearchResult[];
  /** Number of matching passages and documents, including those past the limit. */
  total: number;
  totalDocuments: number;
  stems: Set<string>;
}

export interface SearchOptions {
  /** Restrict results to these documents. Ranking statistics still use the whole library. */
  docIds?: ReadonlySet<string>;
  limit?: number;
  snippetWidth?: number;
}

export function search(index: SearchIndex, query: string, options: SearchOptions = {}): SearchResponse {
  const terms = parseQuery(query);
  const stems = new Set(terms.map((t) => t.stem));
  const n = index.entries.length;
  const weights = terms.map((t) => ({ term: t, idf: idf(n, index.df.get(t.stem) ?? 0) }));
  const missing = terms.filter((t) => !index.df.has(t.stem)).map((t) => t.label);

  const scored: Array<{ entry: IndexEntry; score: number; matched: string[] }> = [];
  if (terms.length > 0 && n > 0) {
    for (const entry of index.entries) {
      if (options.docIds && !options.docIds.has(entry.docId)) continue;
      let score = 0;
      const matched: string[] = [];
      for (const { term, idf: w } of weights) {
        const f = entry.tf.get(term.stem);
        if (!f) continue;
        const norm = 1 - BM25_B + BM25_B * (entry.length / (index.avgLength || 1));
        score += w * ((f * (BM25_K1 + 1)) / (f + BM25_K1 * norm));
        matched.push(term.label);
      }
      if (score > 0) scored.push({ entry, score, matched });
    }
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.entry.docId.localeCompare(b.entry.docId) ||
      a.entry.chunkIndex - b.entry.chunkIndex,
  );

  const limited = scored.slice(0, options.limit ?? RESULT_LIMIT);
  const results: SearchResult[] = limited.map(({ entry, score, matched }, i) => {
    const doc = index.docs.get(entry.docId)!;
    const chunk = doc.chunks[entry.chunkIndex];
    return {
      rank: i + 1,
      score,
      docId: doc.id,
      chunkIndex: chunk.index,
      chunkId: chunk.id,
      matched,
      snippet: makeSnippet(chunk.text, chunk.start, stems, options.snippetWidth),
      citation: formatCitation(doc, chunk),
    };
  });
  return {
    query,
    terms,
    missing,
    commonWordsOnly: terms.length === 0 && tokenize(query).length > 0,
    results,
    total: scored.length,
    totalDocuments: new Set(scored.map((s) => s.entry.docId)).size,
    stems,
  };
}

export interface Excerpt {
  /** Number of the search result this excerpt was taken from. */
  rank: number;
  docId: string;
  chunkIndex: number;
  segments: Segment[];
  start: number;
  end: number;
  citation: string;
}

/**
 * Deterministic extractive picker: for each of the top results, return the single sentence
 * with the most distinct query terms. The text is copied verbatim from the source; nothing is generated.
 */
export function buildExcerpts(index: SearchIndex, response: SearchResponse, count = 3, maxChars = 360): Excerpt[] {
  const out: Excerpt[] = [];
  for (const result of response.results.slice(0, count)) {
    const doc = index.docs.get(result.docId)!;
    const chunk = doc.chunks[result.chunkIndex];
    const all = sentenceSpans(chunk.text, { start: 0, end: chunk.text.length });
    // Prefer body sentences over Markdown heading lines, unless the chunk has nothing else.
    const body = all.filter((sp) => !/^#{1,6}[ \t]/.test(chunk.text.slice(sp.start, sp.end)));
    const spans = body.length > 0 ? body : all;
    let best = spans[0];
    let bestScore = -1;
    for (const span of spans) {
      const hits = findHits(chunk.text.slice(span.start, span.end), response.stems);
      const score = new Set(hits.map((h) => h.stem)).size * 1000 + hits.length;
      if (score > bestScore) {
        bestScore = score;
        best = span;
      }
    }
    let end = best.end;
    let trailing = false;
    if (end - best.start > maxChars) {
      const space = chunk.text.lastIndexOf(" ", best.start + maxChars);
      end = space > best.start ? space : best.start + maxChars;
      trailing = true;
    }
    const text = chunk.text.slice(best.start, end) + (trailing ? "\u2026" : "");
    out.push({
      rank: result.rank,
      docId: doc.id,
      chunkIndex: chunk.index,
      segments: segmentText(text, response.stems),
      start: chunk.start + best.start,
      end: chunk.start + end,
      citation: result.citation,
    });
  }
  return out;
}

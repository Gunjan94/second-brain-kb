/**
 * Deterministic English tokenizer with a light suffix-stripping stemmer.
 * This is NOT a linguistic stemmer (no Porter/Snowball tables); see docs/LIMITATIONS.md.
 */

export const STOPWORDS: ReadonlySet<string> = new Set(
  (
    "a about above after again all also am an and any are as at be because been before being below between both but by " +
    "can could did do does doing down during each few for from further had has have having he her here hers him his how " +
    "i if in into is it its just me more most my no nor not of off on once only or other our out over own same she should " +
    "so some such than that the their them then there these they this those through to too under until up very was we " +
    "were what when where which while who whom why will with would you your yours"
  ).split(" "),
);

export interface Token {
  /** Text exactly as it appears in the source. */
  raw: string;
  /** Lower-cased, diacritics removed. */
  norm: string;
  /** Stemmed form used for indexing and matching. */
  stem: string;
  start: number;
  end: number;
  stop: boolean;
}

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;

export function normalizeWord(word: string): string {
  return word.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
}

/** `it's` becomes `it`, `don't` becomes `dont`. */
function dropApostrophes(word: string): string {
  return word.replace(/['’]s$/, "").replace(/['’]/g, "");
}

export function stem(input: string): string {
  let w = dropApostrophes(input);
  if (w.length <= 3 || /^\d+$/.test(w)) return w;
  if (w.endsWith("ies") && w.length > 4) {
    w = `${w.slice(0, -3)}y`;
  } else if (/(sses|xes|ches|shes)$/.test(w)) {
    w = w.slice(0, -2);
  } else if (/(ss|us|is)$/.test(w)) {
    // class, status, analysis: keep as is
  } else if (w.endsWith("s")) {
    w = w.slice(0, -1);
  }
  if (w.length > 5 && w.endsWith("ing")) {
    w = undouble(w.slice(0, -3));
  } else if (w.length > 5 && w.endsWith("ed")) {
    w = undouble(w.slice(0, -2));
  }
  return w;
}

function undouble(w: string): string {
  return /([^aeiouyls])\1$/.test(w) ? w.slice(0, -1) : w;
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(WORD)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const norm = normalizeWord(raw);
    tokens.push({
      raw,
      norm,
      stem: stem(norm),
      start,
      end: start + raw.length,
      stop: STOPWORDS.has(norm) || STOPWORDS.has(dropApostrophes(norm)) || (norm.length < 2 && !/\d/.test(norm)),
    });
  }
  return tokens;
}

/** Stems of non-stopword tokens, in order: what gets indexed. */
export function indexTerms(text: string): string[] {
  return tokenize(text)
    .filter((t) => !t.stop)
    .map((t) => t.stem);
}

export interface QueryTerm {
  stem: string;
  /** The first word the user typed that produced this stem. */
  label: string;
}

/**
 * Unique query terms. Stopwords are never indexed, so they are dropped here;
 * a query made only of stopwords has no terms.
 */
export function parseQuery(query: string): QueryTerm[] {
  const seen = new Set<string>();
  const terms: QueryTerm[] = [];
  for (const t of tokenize(query)) {
    if (t.stop || seen.has(t.stem)) continue;
    seen.add(t.stem);
    terms.push({ stem: t.stem, label: t.raw });
  }
  return terms;
}

export interface Hit {
  start: number;
  end: number;
  stem: string;
}

/** Character ranges of tokens whose stem is in `stems`. */
export function findHits(text: string, stems: ReadonlySet<string>): Hit[] {
  if (stems.size === 0) return [];
  const hits: Hit[] = [];
  for (const t of tokenize(text)) {
    if (stems.has(t.stem)) hits.push({ start: t.start, end: t.end, stem: t.stem });
  }
  return hits;
}

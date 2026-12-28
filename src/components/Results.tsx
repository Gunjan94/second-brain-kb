import type { Excerpt, SearchResponse } from "../lib/search";
import type { DocumentRecord } from "../lib/types";
import { Segments } from "./Segments";

interface Props {
  response: SearchResponse;
  excerpts: Excerpt[];
  docs: ReadonlyMap<string, DocumentRecord>;
  openKey: string | null;
  onOpen: (docId: string, chunkIndex: number) => void;
  onDownloadReport: () => void;
}

export function Results({ response, excerpts, docs, openKey, onOpen, onDownloadReport }: Props) {
  const { results, total, totalDocuments } = response;
  const top = results[0]?.score ?? 1;

  return (
    <section aria-label="Search results">
      <div className="results-head">
        <p className="muted" role="status" data-testid="result-count">
          {response.commonWordsOnly
            ? "Only common words: add a content word"
            : results.length === 0
              ? "No passages matched."
              : `${total} passage${total === 1 ? "" : "s"} in ${totalDocuments} document${totalDocuments === 1 ? "" : "s"}, ranked by BM25`}
          {response.missing.length > 0 && <> &middot; not found anywhere: <em>{response.missing.join(", ")}</em></>}
        </p>
        {results.length > 0 && (
          <button className="btn small" onClick={onDownloadReport}>
            Download report (HTML)
          </button>
        )}
      </div>

      {excerpts.length > 0 && (
        <section className="excerpts" aria-label="Excerpts" data-testid="excerpts">
          <div className="excerpts-head">
            <h2>Passages worth quoting</h2>
            <span className="badge">Verbatim excerpts &middot; not a generated answer</span>
          </div>
          {excerpts.map((e) => (
            <figure key={`${e.docId}-${e.chunkIndex}`} className="excerpt">
              <blockquote>
                <Segments segments={e.segments} />
              </blockquote>
              <figcaption>
                <button className="link" onClick={() => onOpen(e.docId, e.chunkIndex)}>
                  [{e.rank}] {e.citation}
                </button>
              </figcaption>
            </figure>
          ))}
        </section>
      )}

      <ol className="result-list">
        {results.map((r) => {
          const doc = docs.get(r.docId)!;
          const active = openKey === `${r.docId}:${r.chunkIndex}`;
          return (
            <li key={r.chunkId} className={`result${active ? " active" : ""}`} data-testid="result">
              <div className="result-rank">{r.rank}</div>
              <div className="result-main">
                <div className="result-title">
                  <h3>{doc.title}</h3>
                  {doc.tags.map((t) => (
                    <span key={t} className="tag static">
                      {t}
                    </span>
                  ))}
                </div>
                <p className="citation-line">{r.citation}</p>
                <p className="snippet">
                  {r.snippet.leading && "\u2026 "}
                  <Segments segments={r.snippet.segments} />
                  {r.snippet.trailing && " \u2026"}
                </p>
                <div className="result-foot">
                  <div className="score" title={`BM25 score ${r.score.toFixed(3)}`}>
                    <span className="score-bar">
                      <span style={{ width: `${Math.max(6, (r.score / top) * 100)}%` }} />
                    </span>
                    <span className="muted">score {r.score.toFixed(2)}</span>
                  </div>
                  <span className="muted">matched: {r.matched.join(", ")}</span>
                  <button className="btn small primary-ghost" onClick={() => onOpen(r.docId, r.chunkIndex)}>
                    Open source
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {total > results.length && (
        <p className="muted" data-testid="more-results">
          {total - results.length} more passage{total - results.length === 1 ? "" : "s"} matched. Add a word or a tag filter to narrow the search.
        </p>
      )}
    </section>
  );
}

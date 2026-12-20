import { useEffect, useRef, useState } from "react";
import { citationParts, formatCitation, getContext } from "../lib/citation";
import { parseTags } from "../lib/library";
import { segmentText } from "../lib/search";
import type { DocumentRecord } from "../lib/types";
import { Segments } from "./Segments";

export type ReaderMode = "context" | "document";

interface Props {
  doc: DocumentRecord;
  chunkIndex: number;
  mode: ReaderMode;
  stems: ReadonlySet<string>;
  onMode: (mode: ReaderMode) => void;
  onChunk: (index: number) => void;
  onClose: () => void;
  onRemove: () => void;
  onSaveTags: (tags: string[]) => void;
  onNotify: (message: string) => void;
}

export function Reader({ doc, chunkIndex, mode, stems, onMode, onChunk, onClose, onRemove, onSaveTags, onNotify }: Props) {
  const chunk = doc.chunks[Math.min(chunkIndex, doc.chunks.length - 1)];
  const bodyRef = useRef<HTMLDivElement>(null);
  const [tagText, setTagText] = useState(doc.tags.join(", "));

  useEffect(() => setTagText(doc.tags.join(", ")), [doc.id, doc.tags]);

  const ctx = getContext(doc, chunk.index, 1);
  const text = mode === "document" ? doc.text : ctx.text;
  const offset = mode === "document" ? 0 : ctx.start;
  const segments = segmentText(text, stems, { start: chunk.start - offset, end: chunk.end - offset });

  useEffect(() => {
    bodyRef.current?.querySelector(".in-focus")?.scrollIntoView({ block: "center" });
  }, [doc.id, chunk.index, mode]);

  const parts = citationParts(doc, chunk);
  const citation = formatCitation(doc, chunk);
  const tagsChanged = parseTags(tagText).join(",") !== doc.tags.join(",");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(citation);
      onNotify("Citation copied.");
    } catch {
      onNotify("Could not access the clipboard. Select the citation text and copy it manually.");
    }
  };

  return (
    <aside className="reader" aria-label="Source reader" data-testid="reader">
      <div className="reader-head">
        <div>
          <p className="eyebrow">{doc.kind.toUpperCase()} &middot; {doc.source}</p>
          <h2>{doc.title}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close reader">
          &times;
        </button>
      </div>

      <div className="citation-card" data-testid="citation">
        <p className="eyebrow">Citation</p>
        <p className="citation-text">{citation}</p>
        <div className="row">
          <button className="btn small" onClick={copy}>
            Copy citation
          </button>
          <div className="seg-toggle" role="group" aria-label="Reader view">
            <button className={mode === "context" ? "on" : ""} aria-pressed={mode === "context"} onClick={() => onMode("context")}>
              Passage in context
            </button>
            <button className={mode === "document" ? "on" : ""} aria-pressed={mode === "document"} onClick={() => onMode("document")}>
              Whole document
            </button>
          </div>
        </div>
      </div>

      <div className="reader-body" ref={bodyRef} tabIndex={0} aria-label="Document text">
        {mode === "context" && ctx.hasBefore && <p className="ellipsis">&hellip; earlier text not shown</p>}
        <div className="reader-text">
          <Segments segments={segments} />
        </div>
        {mode === "context" && ctx.hasAfter && <p className="ellipsis">&hellip; later text not shown</p>}
      </div>

      <div className="reader-foot">
        <div className="row">
          <button className="btn small" disabled={chunk.index === 0} onClick={() => onChunk(chunk.index - 1)}>
            &larr; Previous chunk
          </button>
          <span className="muted">
            {parts.chunk}
            {parts.page ? ` \u00b7 ${parts.page}` : ""}
          </span>
          <button className="btn small" disabled={chunk.index >= doc.chunks.length - 1} onClick={() => onChunk(chunk.index + 1)}>
            Next chunk &rarr;
          </button>
        </div>
        <form
          className="tag-edit"
          onSubmit={(e) => {
            e.preventDefault();
            onSaveTags(parseTags(tagText));
          }}
        >
          <label>
            <span className="eyebrow">Tags</span>
            <input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="comma separated" />
          </label>
          <button className="btn small" type="submit" disabled={!tagsChanged}>
            Save tags
          </button>
          <button className="btn small danger-ghost" type="button" onClick={onRemove}>
            Remove document
          </button>
        </form>
      </div>
    </aside>
  );
}

import { useRef, useState } from "react";
import { formatBytes, type StorageInfo } from "../lib/storage";
import { MAX_FILE_BYTES, WARN_LIBRARY_CHARS } from "../lib/library";

export interface ActivityItem {
  id: number;
  name: string;
  status: "ok" | "duplicate" | "error";
  message: string;
}

interface Props {
  tags: Array<{ tag: string; count: number }>;
  activeTags: string[];
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  uploadTags: string;
  onUploadTags: (value: string) => void;
  onFiles: (files: File[]) => void;
  onNote: () => void;
  onSample: () => void;
  activity: ActivityItem[];
  busy: boolean;
  stats: { documents: number; chunks: number; chars: number; storedChars: number };
  storage: StorageInfo;
  onPersist: () => void;
}

export function Shelf(props: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const { stats, storage } = props;
  const approxBytes = stats.storedChars * 2;
  const quotaPct = storage.usage !== undefined && storage.quota ? Math.min(100, (storage.usage / storage.quota) * 100) : undefined;

  return (
    <aside className="shelf" aria-label="Library shelf">
      <section className="panel">
        <h2>Add to the library</h2>
        <label
          className={`dropzone${drag ? " drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            props.onFiles([...e.dataTransfer.files]);
          }}
        >
          <input
            ref={input}
            type="file"
            multiple
            accept=".txt,.md,.markdown,.pdf,.docx"
            aria-label="Add documents"
            data-testid="file-input"
            onChange={(e) => {
              props.onFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <span className="drop-title">{props.busy ? "Reading files\u2026" : "Drop files or click to choose"}</span>
          <span className="muted">TXT, Markdown, PDF, DOCX &middot; up to {MAX_FILE_BYTES / (1024 * 1024)} MB each</span>
        </label>
        <label className="field compact">
          <span>Tags for new items</span>
          <input
            value={props.uploadTags}
            onChange={(e) => props.onUploadTags(e.target.value)}
            placeholder="e.g. reading, 2026"
            aria-label="Tags for new items"
          />
        </label>
        <div className="row">
          <button className="btn small" onClick={props.onNote}>
            Write a note
          </button>
          <button className="btn small" onClick={props.onSample}>
            Load sample library
          </button>
        </div>
        {props.activity.length > 0 && (
          <ul className="activity" aria-label="Recent imports">
            {props.activity.map((a) => (
              <li key={a.id} className={a.status}>
                <strong>{a.name}</strong>
                <span>{a.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Tags</h2>
          {props.activeTags.length > 0 && (
            <button className="link" onClick={props.onClearTags}>
              Clear
            </button>
          )}
        </div>
        {props.tags.length === 0 ? (
          <p className="muted">Tags you add will appear here.</p>
        ) : (
          <>
            <div className="tag-cloud" role="group" aria-label="Filter by tag">
              {props.tags.map(({ tag, count }) => (
                <button
                  key={tag}
                  className={`tag${props.activeTags.includes(tag) ? " on" : ""}`}
                  aria-pressed={props.activeTags.includes(tag)}
                  onClick={() => props.onToggleTag(tag)}
                >
                  {tag} <span>{count}</span>
                </button>
              ))}
            </div>
            <p className="muted small">With several tags selected, a document must have all of them.</p>
          </>
        )}
      </section>

      <details className="panel storage" data-testid="storage-panel">
        <summary>
          <h2>Storage &amp; limits</h2>
        </summary>
        <dl>
          <dt>In this library</dt>
          <dd>
            {stats.documents} documents &middot; {stats.chunks} chunks &middot; {stats.chars.toLocaleString("en-US")} characters
          </dd>
          <dt>Approx. stored size</dt>
          <dd>
            {formatBytes(approxBytes)} <span className="muted">(text plus chunk copies, before browser overhead)</span>
          </dd>
          <dt>Browser reports</dt>
          <dd>
            {storage.supported ? (
              <>
                {formatBytes(storage.usage)} used of about {formatBytes(storage.quota)}
                {quotaPct !== undefined && <span className="meter"><span style={{ width: `${Math.max(1, quotaPct)}%` }} /></span>}
                <span className="muted"> estimates for this whole site, not only the library</span>
              </>
            ) : (
              "not available in this browser"
            )}
          </dd>
          <dt>Persistence</dt>
          <dd>
            {storage.persisted ? "Granted: the browser should not evict this data." : "Not granted: the browser may evict data under disk pressure."}
            {!storage.persisted && storage.supported && (
              <button className="link" onClick={props.onPersist}>
                Ask the browser to keep it
              </button>
            )}
          </dd>
        </dl>
        <ul className="limits">
          <li>Everything is kept in this browser&rsquo;s IndexedDB. Nothing is uploaded.</li>
          <li>Clearing site data, or using a private window, deletes the library. Save a JSON backup regularly.</li>
          <li>The browser, not this app, sets the quota. A second browser or device starts empty.</li>
          <li>
            Search rebuilds an in-memory index in this tab. Beyond about {(WARN_LIBRARY_CHARS / 1_000_000).toFixed(0)} million characters
            it gets slow.
          </li>
        </ul>
        {stats.chars > WARN_LIBRARY_CHARS && (
          <p className="warn">This library is large. Expect slow indexing; consider splitting it.</p>
        )}
      </details>
    </aside>
  );
}

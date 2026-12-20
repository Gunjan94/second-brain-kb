import { useEffect, useRef, useState, type ReactNode } from "react";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  labelId: string;
}

function Modal({ title, onClose, children, footer, labelId }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={labelId} ref={ref}>
        <h2 id={labelId}>{title}</h2>
        <div className="modal-body">{children}</div>
        <div className="modal-footer">{footer}</div>
      </div>
    </div>
  );
}

export function ConfirmRemoveDialog(props: {
  title: string;
  chunks: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      title={`Remove \u201c${props.title}\u201d?`}
      labelId="confirm-title"
      onClose={props.onCancel}
      footer={
        <>
          <button className="btn" data-autofocus onClick={props.onCancel}>
            Keep it
          </button>
          <button className="btn danger" onClick={props.onConfirm}>
            Remove document
          </button>
        </>
      }
    >
      <p>
        This deletes the document, its {props.chunks} chunk{props.chunks === 1 ? "" : "s"} and its full text from this
        browser. It cannot be undone unless you have saved a library JSON that contains it.
      </p>
    </Modal>
  );
}

export function ConfirmImportDialog(props: {
  fileName: string;
  total: number;
  fresh: number;
  existing: number;
  currentCount: number;
  rebuilt: number;
  onCancel: () => void;
  onMerge: () => void;
  onReplace: () => void;
}) {
  return (
    <Modal
      title="Load library file"
      labelId="import-title"
      onClose={props.onCancel}
      footer={
        <>
          <button className="btn" onClick={props.onCancel}>
            Cancel
          </button>
          <button className="btn danger" onClick={props.onReplace}>
            Replace current library
          </button>
          <button className="btn primary" data-autofocus onClick={props.onMerge}>
            Merge into library
          </button>
        </>
      }
    >
      <p>
        <strong>{props.fileName}</strong> contains {props.total} document{props.total === 1 ? "" : "s"}:{" "}
        {props.fresh} new, {props.existing} already in your library.
      </p>
      {props.rebuilt > 0 && (
        <p className="muted">
          {props.rebuilt} document{props.rebuilt === 1 ? "" : "s"} had inconsistent chunks, so they were re-chunked from their text.
        </p>
      )}
      <p className="muted">
        Merge keeps everything you have now. Replace removes the {props.currentCount} document
        {props.currentCount === 1 ? "" : "s"} currently stored in this browser.
      </p>
    </Modal>
  );
}

export function NoteDialog(props: {
  defaultTags: string;
  onCancel: () => void;
  onSave: (note: { title: string; text: string; tags: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [tags, setTags] = useState(props.defaultTags);
  return (
    <Modal
      title="Write a note"
      labelId="note-title"
      onClose={props.onCancel}
      footer={
        <>
          <button className="btn" onClick={props.onCancel}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={text.trim().length < 20}
            onClick={() => props.onSave({ title, text, tags })}
          >
            Add to library
          </button>
        </>
      }
    >
      <label className="field">
        <span>Title</span>
        <input data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled note" />
      </label>
      <label className="field">
        <span>Tags (comma separated)</span>
        <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="reading, ideas" />
      </label>
      <label className="field">
        <span>Note text</span>
        <textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="At least 20 characters." />
      </label>
    </Modal>
  );
}

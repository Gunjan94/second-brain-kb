import type { Segment } from "../lib/search";

/** Renders text runs, wrapping query hits in <mark>. */
export function Segments({ segments }: { segments: readonly Segment[] }) {
  return (
    <>
      {segments.map((s, i) => {
        const cls = s.focus ? "in-focus" : undefined;
        const inner = s.hit ? <mark>{s.text}</mark> : s.text;
        return cls ? (
          <span key={i} className={cls}>
            {inner}
          </span>
        ) : (
          <span key={i}>{inner}</span>
        );
      })}
    </>
  );
}

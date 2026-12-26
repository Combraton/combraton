import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import type { useHands } from "./use-hands.ts";

/** What to do next while an arrow is drawn with the keys, and what a screen reader hears of a move. */
export function HandWords({
  hands: { arrow, can, told },
  edits,
  bottom,
}: {
  readonly hands: ReturnType<typeof useHands>;
  readonly edits: CanvasEdits;
  readonly bottom: number;
}) {
  const isChoosing = arrow !== null && arrow.to === null;
  return (
    <>
      <p role="status" className="sr-only">
        {told}
      </p>
      <p
        role="status"
        style={{ bottom }}
        className={
          isChoosing
            ? "pointer-events-none absolute left-1/2 z-10 w-max max-w-[min(600px,calc(100%-140px))] -translate-x-1/2 rounded-[10px] border border-primary bg-card px-3.5 py-2 text-sm shadow-raised"
            : "sr-only"
        }
      >
        {isChoosing
          ? `Choose the step after ${edits.nameOf(arrow.from)}, with a click or with the arrow keys and Enter. Escape ends this.`
          : ""}
        {isChoosing && can && can.size > 0 ? (
          // For the eye, the edge of a card says the same.
          <span className="sr-only"> It can go to {[...can].map(edits.nameOf).join(", ")}.</span>
        ) : null}
      </p>
    </>
  );
}

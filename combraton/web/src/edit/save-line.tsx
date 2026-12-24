import type { Edits } from "./drawing-store.ts";
import { savedWord } from "./saving-words.ts";

/** What the last change did, and whether the server has it. */
export function SaveLine({
  edits,
  className,
}: {
  readonly edits: Edits;
  readonly className: string;
}) {
  // A failed save says it in its notice, with the reason.
  const word = edits.failed ? null : savedWord(edits);
  return (
    // Not read out while the person types: it would talk over every letter.
    <p role="status" aria-live={edits.typing ? "off" : "polite"} className={className}>
      {edits.said ? <span className="font-medium">{edits.said}</span> : null}
      {word ? <span className="text-muted-foreground"> {word}</span> : null}
    </p>
  );
}

// oxlint-disable effecttsgo/global-timers -- A message on screen, with no Effect runtime.
import { useEffect, useEffectEvent } from "react";

import type { Message } from "../edit/use-canvas-edits.ts";
import { Button } from "../parts/button.tsx";

/**
 * A plain place for a short message about a change, with its way back. The bar of a drawing brings a
 * better one, which then replaces this.
 */
export function Said({
  message,
  onGone,
}: {
  readonly message: Message | null;
  readonly onGone: () => void;
}) {
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => gone(), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  const { words, undo } = message ?? { words: "" };
  return (
    <div
      role="status"
      className={
        message
          ? "absolute bottom-full mb-2 flex w-max max-w-full items-center gap-3 rounded-[10px] bg-foreground px-3.5 py-2.5 text-[0.84375rem] text-background shadow-raised"
          : ""
      }
    >
      {words}
      {undo ? (
        <Button
          look="quiet"
          size="small"
          // The colours of the message, which are those of the page turned round.
          className="border-background/40! text-background! hover:bg-background/15!"
          onClick={() => {
            undo();
            onGone();
          }}
        >
          Undo
        </Button>
      ) : null}
    </div>
  );
}

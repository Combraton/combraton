// oxlint-disable effecttsgo/global-timers -- A note on screen, with no Effect runtime.
import { useEffect, useState } from "react";

import type { DrawingStore, Edits } from "../edit/drawing-store.ts";
import { Button } from "../parts/button.tsx";
import { removedStep } from "./run-words.ts";

/** How long the note stays when nobody is on it. */
const stays = 6000;

/** After a step was removed: a short note with the way back. It waits while somebody is on it. */
export function StepRemoved({
  edits,
}: {
  readonly edits: Pick<Edits, "past"> & { readonly store: DrawingStore };
}) {
  const last = edits.past.at(-1);
  // What was removed before this page opened is not news.
  const [done, setDone] = useState(last);
  const [held, setHeld] = useState(false);
  const shows = last !== done && removedStep(last);
  useEffect(() => {
    if (!shows || held) return undefined;
    const clock = setTimeout(() => setDone(last), stays);
    return () => clearTimeout(clock);
  }, [shows, held, last]);
  if (!shows) return null;
  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="absolute bottom-full mb-6 flex items-center gap-3 rounded-[10px] bg-foreground px-3.5 py-2.5 text-[0.84375rem] text-background shadow-raised"
    >
      <span>Step removed</span>
      <Button size="small" aria-label="Undo: put the step back" onClick={edits.store.undo}>
        Undo
      </Button>
    </div>
  );
}

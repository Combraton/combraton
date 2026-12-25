// oxlint-disable effecttsgo/global-timers -- A note on screen, with no Effect runtime.
import { useCallback, useEffect, useState } from "react";

import type { DrawingStore, Edits } from "../edit/drawing-store.ts";
import { Button } from "../parts/button.tsx";
import { removedStep } from "./run-words.ts";

/** How long the note stays when nobody is on it. */
const stays = 6000;

// One note for one removal, so that a new one never begins with a pointer that has long gone.
function Note({ onUndo, onDone }: { readonly onUndo: () => void; readonly onDone: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return undefined;
    const clock = setTimeout(onDone, stays);
    return () => clearTimeout(clock);
  }, [held, onDone]);
  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="absolute bottom-full mb-6 flex items-center gap-3 rounded-[10px] bg-foreground px-3.5 py-2.5 text-[0.84375rem] text-background shadow-raised"
    >
      <span>Step removed</span>
      <Button size="small" aria-label="Undo: put the step back" onClick={onUndo}>
        Undo
      </Button>
    </div>
  );
}

/** After a step was removed: a short note with the way back. It waits while somebody is on it. */
export function StepRemoved({
  edits: { past, store },
}: {
  readonly edits: Pick<Edits, "past"> & { readonly store: DrawingStore };
}) {
  const last = past.at(-1);
  // What was removed before this page opened is not news.
  const [seen, setSeen] = useState({ last, count: past.length, number: 0, isNews: false });
  if (last !== seen.last || past.length !== seen.count) {
    // Taking a later change back leads to an old removal, which is not news either.
    const isNews = past.length > seen.count && removedStep(last);
    setSeen({ last, count: past.length, number: seen.number + 1, isNews });
  }
  const done = useCallback(() => setSeen((now) => ({ ...now, isNews: false })), []);
  return seen.isNews ? <Note key={seen.number} onUndo={store.undo} onDone={done} /> : null;
}

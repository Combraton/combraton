// oxlint-disable effecttsgo/global-timers -- A message on screen, with no Effect runtime.
import type { PathName } from "@combraton/drawing/views";
import { useEffect, useEffectEvent, useState } from "react";

import { removedStep } from "../bars/run-words.ts";
import type { Edits } from "../edit/drawing-store.ts";
import type { Changes } from "../edit/store-state.ts";
import type { Message } from "../edit/use-canvas-edits.ts";
import { Button } from "../parts/button.tsx";

/** How long a message stays when nobody is on it. */
const stays = 6000;

/**
 * What was just done to a drawing, in one place. A message is about the last change, so the next one
 * takes it away, and its Undo takes back only what it names.
 */
export function useSaid({
  past,
  store,
  about,
}: Pick<Edits, "past"> & {
  readonly store: Pick<Changes, "undo">;
  /** The path on the screen. What was said about another one is over, and so is its Undo. */
  readonly about?: PathName | undefined;
}) {
  const last = past.at(-1);
  // What was removed before this page opened is not news.
  const [now, setNow] = useState<{
    readonly last: typeof last;
    readonly count: number;
    readonly about: PathName | undefined;
    readonly message: Message | null;
    /** The same words can be said again, and then stay as long again. */
    readonly number: number;
  }>({ last, count: past.length, about, message: null, number: 0 });
  if (last !== now.last || past.length !== now.count || about !== now.about) {
    // Taking a later change back leads to an old removal, which is not news either.
    const isRemoved = past.length > now.count && removedStep(last);
    const undo = { says: "Undo: put the step back", act: store.undo };
    setNow({
      last,
      count: past.length,
      about,
      message: isRemoved ? { words: "Step removed", undo } : null,
      number: now.number + 1,
    });
  }
  const say = (message: Message | null) =>
    setNow((before) => ({ ...before, message, number: before.number + 1 }));
  return { message: now.message, number: now.number, say, onDone: () => say(null) };
}

/** A short message over the bar, with its way back. It waits while the pointer or the keyboard is on it. */
export function Said({
  message,
  number,
  onDone,
}: {
  readonly message: Message | null;
  readonly number: number;
  readonly onDone: () => void;
}) {
  return (
    // Always there, because a screen reader hears only of what changes in it.
    <div role="status" className="absolute bottom-full mb-6 max-w-full">
      {message ? <Note key={number} message={message} onDone={onDone} /> : null}
    </div>
  );
}

// One note for one message, so that a new one never begins with a pointer that has long gone.
function Note({
  message: { words, undo },
  onDone,
}: {
  readonly message: Message;
  readonly onDone: () => void;
}) {
  const [isHeld, setIsHeld] = useState(false);
  const done = useEffectEvent(onDone);
  useEffect(() => {
    if (isHeld) return undefined;
    const clock = setTimeout(() => done(), stays);
    return () => clearTimeout(clock);
  }, [isHeld]);
  return (
    <div
      onPointerEnter={() => setIsHeld(true)}
      onPointerLeave={() => setIsHeld(false)}
      onFocus={() => setIsHeld(true)}
      onBlur={() => setIsHeld(false)}
      className="flex w-max max-w-full items-center gap-3 rounded-[10px] bg-foreground px-3.5 py-2.5 text-[0.84375rem] text-background shadow-raised"
    >
      <span>{words}</span>
      {undo ? (
        <Button
          look="quiet"
          size="small"
          aria-label={undo.says}
          // The colours of the message, which are those of the page turned round.
          className="border-background/40! text-background! hover:bg-background/15!"
          onClick={() => {
            undo.act();
            onDone();
          }}
        >
          Undo
        </Button>
      ) : null}
    </div>
  );
}

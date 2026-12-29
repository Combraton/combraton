// One step back or forth through the changes of a drawing.
import * as Equal from "effect/Equal";

import { bringTogether } from "./bring-together.ts";
import { type Edits, sentenceOf } from "./store-state.ts";

/** Which way: `from` has the change that is undone or done again, and it goes to `to`. */
export interface Way {
  readonly from: "past" | "future";
  readonly to: "past" | "future";
  readonly word: string;
}

/**
 * Takes the last change back, or makes it again. Only what that change touched moves, and only where
 * nothing has happened to it since. `null` when there is none.
 */
export function travelled(now: Edits, { from, to, word }: Way): Partial<Edits> | null {
  const done = now[from].at(-1);
  const { mine } = now;
  if (!done || !mine) return null;
  const [start, end] = from === "past" ? [done.after, done.before] : [done.before, done.after];
  const next = bringTogether(start, mine, end).drawing;
  const moved = !Equal.equals(next, mine);
  return {
    mine: next,
    [from]: now[from].slice(0, -1),
    [to]: moved ? [...now[to], done] : now[to],
    said: moved
      ? `${word} ${sentenceOf(mine, next)}`
      : "Nothing to undo there. It was changed somewhere else since.",
    typing: false,
    news: null,
    loopGone: null,
  };
}

// Which commands of a work were read in this window. It outlives the drawing, so that a person who comes
// back from another page is not asked to read the same text again. Nothing of it is saved.
import type { Calls } from "../calls.ts";
import { onlyRead, type Seen } from "./read-commands.ts";

const kept = new WeakMap<Calls, Map<string, Seen>>();

/** What was read of this work so far. */
export const readSoFar = (calls: Calls, workId: string): Seen =>
  kept.get(calls)?.get(workId) ?? new Map();

/** Keeps what was read to its end. What was only seen in part begins anew on the next page. */
export function keepRead(calls: Calls, workId: string, seen: Seen): void {
  const works = kept.get(calls) ?? new Map<string, Seen>();
  kept.set(calls, works);
  works.set(workId, onlyRead(seen));
}

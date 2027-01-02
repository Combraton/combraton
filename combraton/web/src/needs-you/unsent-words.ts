// Asks before the page goes while the person has typed words to a request and did not send them.
import { oneLine } from "@combraton/drawing";
import type { OpenRequest } from "@combraton/drawing/views";

import type { Calls } from "../calls.ts";
import { warnBeforeClose } from "../parts/warn-before-close.ts";
import { allWorkStore } from "../use-all-work.ts";

/** A note for the step before the question, an answer of the person's own, or a note for another try. */
export type Kind = "note" | "answer" | "redo";

/** The request that the words are for, or the paused run, by its id. */
export type About = Pick<OpenRequest, "requestId" | "title"> & {
  /** Tells the words apart where one id can ask more than once, as a run that pauses again. */
  readonly key?: string;
};

const placeOf = (kind: Kind, title: string): string =>
  kind === "redo" ? `Your note for another try of “${title}”` : `Your ${kind} to “${title}”`;

/**
 * Warns as long as words are kept that are not sent, also where no place shows their request. The rows
 * of all work say when nobody asks it any more.
 */
export function createWarnings(calls: Calls) {
  const held = new Map<string, { requestId: string; wasOpen: boolean; letGo: () => void }>();
  const closed = new Set<string>();
  const rows = allWorkStore(calls);
  let stop: (() => void) | null = null;
  const rest = () => {
    if (held.size > 0) return;
    stop?.();
    stop = null;
  };
  const release = (key: string) => {
    held.get(key)?.letGo();
    held.delete(key);
    rest();
  };
  const look = () => {
    const open = new Set(
      rows.read().state.flatMap(({ requestIds, pausedRunIds }) => [...requestIds, ...pausedRunIds]),
    );
    for (const id of open) closed.delete(id);
    for (const [key, one] of held) {
      // The rows can hear of a new request later than its card.
      if (open.has(one.requestId)) one.wasOpen = true;
      else if (one.wasOpen) closed.add(one.requestId);
      // Its field can stay a moment longer, and take one more letter.
      if (closed.has(one.requestId)) release(key);
    }
  };
  const hold = (key: string, kind: Kind, { requestId, title }: About) => {
    if (held.has(key)) return;
    const letGo = warnBeforeClose(placeOf(kind, oneLine(title)));
    held.set(key, { requestId, wasOpen: false, letGo });
    stop ??= rows.subscribe(look);
    look();
    rest();
  };
  return { hold, release };
}

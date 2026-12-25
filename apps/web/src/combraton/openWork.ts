// Which work of a chat is open. Upstream keeps a set of what the person opened. What stands open from
// the start, as the work in the chat of a step does, needs a second word in that set: closed by them.
import { RunId } from "@combraton-base/contracts";

const closed = (id: string) => `closed ${id}`;
const alone = (id: string) => `alone ${id}`;

/** What the person chose for `id`, or `null` when they left it as it was. */
export function isKeptOpen(kept: ReadonlySet<string> | undefined, id: string): boolean | null {
  if (kept?.has(id)) return true;
  return kept?.has(closed(id)) ? false : null;
}

/** Writes down in `kept` what the person chose for `id`. */
export function keepOpen(kept: Set<string>, id: string, isOpen: boolean) {
  kept.delete(isOpen ? closed(id) : id);
  kept.add(isOpen ? id : closed(id));
}

/** Writes down that the person touched a line that stands by itself: it goes into no group later. */
export const keepAlone = (kept: Set<string>, id: string) => void kept.add(alone(id));

/** Whether the line `id` stays by itself. */
export const isKeptAlone = (kept: ReadonlySet<string> | undefined, id: string): boolean =>
  kept?.has(alone(id)) ?? false;

/** The turns that are open after a click on `runId`. `standsOpen` says how a turn is at first. */
export function toggled(
  kept: ReadonlySet<RunId>,
  runId: RunId,
  standsOpen: boolean,
): ReadonlySet<RunId> {
  const next = new Set(kept);
  const isOpen = isKeptOpen(kept, runId) ?? standsOpen;
  next.delete(isOpen ? runId : RunId.make(closed(runId)));
  // Only the choice against the start has to be written down.
  if (isOpen === standsOpen) next.add(isOpen ? RunId.make(closed(runId)) : runId);
  return next;
}

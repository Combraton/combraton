// When to tell a person who looks elsewhere about a piece of work, and when to take it back.
import { saysYouStopped } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";

/** What a notice says about a piece of work. */
export type About = "asks" | "paused" | "finished";

/** What a row showed the last time it was seen. */
export interface Seen {
  readonly requests: number;
  readonly newestRequest: string | null;
  readonly state: WorkRow["state"];
}

const titles: Readonly<Record<About, string>> = {
  asks: "A workflow needs you",
  paused: "A workflow is paused",
  finished: "A workflow is finished",
};

/** The word on the button of the app's small message, which leads to the work. */
export const openWords = "Open";

function newsIn(before: Seen, row: WorkRow): About | null {
  // One may be answered just as the next one arrives, so that their number stays the same.
  const isAnother = row.newestRequest !== null && row.newestRequest !== before.newestRequest;
  if (row.requests > before.requests || (row.requests === before.requests && isAnother)) {
    return "asks";
  }
  if (row.state === before.state) return null;
  // The person knows what they stopped themselves.
  if (row.state === "paused") return saysYouStopped(row.now) ? null : "paused";
  return row.state === "done" ? "finished" : null;
}

/** What to say about a row, or `null` when nothing new has come about for the person. */
export function noticeFor(
  before: Seen | undefined,
  row: WorkRow,
): { readonly about: About; readonly title: string; readonly body: string } | null {
  // A row seen for the first time says nothing: it may have waited for days.
  if (before === undefined || row.archived) return null;
  const about = newsIn(before, row);
  // The name of the work only: what it does now may quote a command, a path or an agent.
  return about === null ? null : { about, title: titles[about], body: row.title };
}

/** Whether what a notice said is still so. A request answered elsewhere no longer waits. */
export function stillHolds(about: About, row: WorkRow): boolean {
  if (row.archived) return false;
  if (about === "asks") return row.requests > 0;
  return row.state === (about === "paused" ? "paused" : "done");
}

/** What to remember of a row for the next time. */
export const seenOf = ({ requests, newestRequest, state }: WorkRow): Seen => ({
  requests,
  newestRequest,
  state,
});

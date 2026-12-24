// When to tell a person who looks elsewhere about a piece of work, and when to take it back.
import { saysYouStopped } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";

/** What a notice says about a piece of work. */
export type About = "asks" | "paused" | "finished";

/** What a row showed the last time it was seen. */
export interface Seen {
  readonly requests: number;
  readonly state: WorkRow["state"];
}

const titles: Readonly<Record<About, string>> = {
  asks: "A workflow needs you",
  paused: "A workflow is paused",
  finished: "A workflow is finished",
};

function newsIn(before: Seen, row: WorkRow): About | null {
  if (row.requests > before.requests) return "asks";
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
export const seenOf = ({ requests, state }: WorkRow): Seen => ({ requests, state });

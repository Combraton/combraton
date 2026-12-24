// When to tell a person who looks elsewhere about a piece of work, and when to take it back.
import type { WorkRow } from "@combraton/drawing/views";

/** What a notice says about a piece of work. */
export type About = "asks" | "paused" | "finished";

/** What a row showed the last time it was seen. */
export interface Seen {
  readonly requestIds: readonly string[];
  readonly pausedRunIds: readonly string[];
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
  // By their ids: one may be answered just as the next arrives, so that their number stays.
  if (row.requestIds.some((id) => !before.requestIds.includes(id))) return "asks";
  // By run, for the same reason: with two paths one can pause while the other is paused.
  if (row.pausedRunIds.some((id) => !before.pausedRunIds.includes(id))) return "paused";
  return row.state === "done" && before.state !== "done" ? "finished" : null;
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
  return about === "paused" ? row.pausedRunIds.length > 0 : row.state === "done";
}

/** What to remember of a row for the next time. */
export const seenOf = ({ requestIds, pausedRunIds, state }: WorkRow): Seen => ({
  requestIds,
  pausedRunIds,
  state,
});

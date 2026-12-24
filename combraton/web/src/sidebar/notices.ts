// When to tell a person who looks elsewhere that a piece of work needs them.
import type { WorkRow } from "@combraton/drawing/views";

/** What a row waited for the last time it was seen. */
export interface Seen {
  readonly requests: number;
  readonly paused: boolean;
}

/** What to say about a row, or `null` when nothing new waits for the person in it. */
export function noticeFor(
  before: Seen | undefined,
  row: WorkRow,
): { readonly title: string; readonly body: string } | null {
  // A row seen for the first time says nothing: it may have waited for days.
  if (before === undefined || row.archived) return null;
  const body = `${row.title}. ${row.now}`;
  if (row.requests > before.requests) return { title: "A workflow needs you", body };
  const paused = row.state === "paused" && !before.paused;
  return paused ? { title: "A workflow is paused", body } : null;
}

/** What to remember of a row for the next time. */
export const seenOf = ({ requests, state }: WorkRow): Seen => ({
  requests,
  paused: state === "paused",
});

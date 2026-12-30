// When to tell a person who looks elsewhere about a piece of work, and when to take it back.
import { listed, showSentence } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";

import { isStart } from "../schedule/last-times.ts";

/** What a notice says about a piece of work. */
export type About = "asks" | "paused" | "finished" | "drawn" | "notDrawn";

/** What a row showed the last time it was seen. */
export interface Seen {
  readonly requestIds: readonly string[];
  readonly pausedRunIds: readonly string[];
  /** While an agent draws anew, that of the runs before. */
  readonly state: WorkRow["state"];
  /** When a question of the drawing itself was last seen waiting, and when it was first seen gone. */
  readonly askedAt: string | null;
  readonly answeredAt: string | null;
  /** Whether an agent was drawing. */
  readonly beingDrawn: boolean;
}

const what: Readonly<Record<About, string>> = {
  asks: "a workflow needs you",
  paused: "a workflow is paused",
  finished: "a workflow is finished",
  drawn: "a workflow is drawn",
  notDrawn: "a workflow could not be drawn",
};

// The schedule started the run that waits now, so the person may not know that anything went on.
function isByClock(about: About, { schedule }: WorkRow): boolean {
  const waits = about === "asks" ? "needsYou" : about === "paused" ? "paused" : null;
  if (waits === null || schedule === undefined) return false;
  return schedule.lastTimes.some((time) => isStart(time) && time.run?.state === waits);
}

// The project's name and our own words. The name of a work may be an agent's words, and what a
// row says may quote a command or a path: neither may stand on a locked screen.
function titleFor(about: About, row: WorkRow, project: string | null): string {
  const says = isUndrawn(about, row)
    ? "a workflow was not drawn"
    : isByClock(about, row)
      ? what[about].replace("a workflow", "a scheduled workflow")
      : what[about];
  return project === null
    ? `${says.charAt(0).toUpperCase()}${says.slice(1)}`
    : `${project}: ${says}`;
}

const small: Readonly<Record<About, { readonly says: string; readonly button: string }>> = {
  asks: { says: "needs you.", button: "Open it" },
  paused: { says: "stopped and waits for you.", button: "Open it" },
  finished: { says: "finished. The receipt is ready.", button: "See the receipt" },
  drawn: { says: "is drawn. Look at it, then run it.", button: "Open it" },
  notDrawn: { says: "could not be drawn.", button: "Open it" },
};

const nameOf = ({ title }: WorkRow) => `“${showSentence(title)}”`;

/** What the app's small message says and what is on its button. Only there the work is named. */
export function wordsInApp(about: About, row: WorkRow) {
  const { says, button } = small[about];
  return { title: `${nameOf(row)} ${isUndrawn(about, row) ? "was not drawn." : says}`, button };
}

const many: Readonly<Record<About, string>> = {
  asks: "need you",
  paused: "stopped and wait for you",
  finished: "finished",
  drawn: "are drawn",
  notDrawn: "were not drawn",
};

/** One small message for all of these, the newest last: how many, and the names of the newest. */
export function wordsForMany(about: About, rows: readonly WorkRow[]) {
  const newest = rows.slice(-3).toReversed().map(nameOf);
  const others = rows.length - newest.length;
  const names = listed(others > 0 ? [...newest, `${others} more`] : newest);
  return { title: `${rows.length} workflows ${many[about]}.`, names };
}

// So much time may lie between an answer that ends a run and its end.
const MOMENT = 5000;

// The answer of the person was the last thing that happened. The row counts the steps of one path
// only, so it is told by the time: nothing worked on after it, on either path.
function endedByAnswer({ askedAt, answeredAt }: Seen, { chats, updatedAt }: WorkRow): boolean {
  if (askedAt === null) return false;
  if (chats.some(({ endedAt }) => endedAt !== null && endedAt > askedAt)) return false;
  return Date.parse(updatedAt) - Date.parse(answeredAt ?? updatedAt) < MOMENT;
}

const chatThatDrew = ({ chats }: WorkRow) => chats.find(({ stepId }) => stepId === null);
// It ended before its agent had a chat. The person may have stopped it, and no row tells that.
const isUndrawn = (about: About, row: WorkRow) =>
  about === "notDrawn" && chatThatDrew(row) === undefined;
const isBeingDrawn = (row: WorkRow) =>
  row.state === "drawing" || chatThatDrew(row)?.state === "working";

// How the drawing ended, as long as nothing came after it. The person's own stop is no news to them.
function drawingEnd(row: WorkRow): "drawn" | "notDrawn" | null {
  if (isBeingDrawn(row) || (row.state !== "draft" && row.state !== "couldNotDraw")) return null;
  const end = chatThatDrew(row)?.state;
  if (end === "stopped") return null;
  return end === "failed" || row.state === "couldNotDraw" ? "notDrawn" : "drawn";
}

function newsIn(before: Seen, row: WorkRow): About | null {
  // By their ids: one may be answered just as the next arrives, so that their number stays.
  if (row.requestIds.some((id) => !before.requestIds.includes(id))) return "asks";
  // By run, for the same reason: with two paths one can pause while the other is paused.
  if (row.pausedRunIds.some((id) => !before.pausedRunIds.includes(id))) return "paused";
  const drawing = before.beingDrawn ? drawingEnd(row) : null;
  if (drawing !== null) return drawing;
  if (row.state !== "done" || before.state === "done") return null;
  return endedByAnswer(before, row) ? null : "finished";
}

/** What to say about a row, or `null` when nothing new has come about for the person. */
export function noticeFor(
  before: Seen | undefined,
  row: WorkRow,
  project: string | null,
): { readonly about: About; readonly title: string; readonly body: string } | null {
  // A row seen for the first time says nothing: it may have waited for days.
  if (before === undefined || row.archived) return null;
  const about = newsIn(before, row);
  return about === null ? null : { about, title: titleFor(about, row, project), body: "" };
}

/** Whether what a notice said is still so. A request answered elsewhere no longer waits. */
export function stillHolds(about: About, row: WorkRow): boolean {
  if (row.archived) return false;
  if (about === "asks") return row.requests > 0;
  if (about === "paused") return row.pausedRunIds.length > 0;
  return about === "finished" ? row.state === "done" : drawingEnd(row) === about;
}

/** What to remember of a row for the next time, after what was seen `before`. */
export function seenOf(row: WorkRow, before?: Seen): Seen {
  const { requestIds, pausedRunIds, chats, updatedAt } = row;
  const state = row.state === "drawing" && before ? before.state : row.state;
  const now = { requestIds, pausedRunIds, state, beingDrawn: isBeingDrawn(row) };
  if (requestIds.length > 0) {
    // An agent that asked goes on to work after the answer, so the end is not the person's doing.
    const agentAsks = chats.some((chat) => chat.state === "needsYou");
    return { ...now, askedAt: agentAsks ? null : updatedAt, answeredAt: null };
  }
  const { askedAt = null, answeredAt = null } = before ?? {};
  return { ...now, askedAt, answeredAt: askedAt === null ? null : (answeredAt ?? updatedAt) };
}

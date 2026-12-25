// When to tell a person who looks elsewhere about a piece of work, and when to take it back.
import { showSentence } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";

/** What a notice says about a piece of work. */
export type About = "asks" | "paused" | "finished";

/** What a row showed the last time it was seen. */
export interface Seen {
  readonly requestIds: readonly string[];
  readonly pausedRunIds: readonly string[];
  readonly state: WorkRow["state"];
  /** How many steps were done when a question of the drawing itself waited last. */
  readonly doneWhenAsked: number | null;
}

const what: Readonly<Record<About, string>> = {
  asks: "a workflow needs you",
  paused: "a workflow is paused",
  finished: "a workflow is finished",
};

// The project's name and our own words. The name of a work may be an agent's words, and what a
// row says may quote a command or a path: neither may stand on a locked screen.
const titleFor = (about: About, project: string | null) =>
  project === null
    ? `${what[about].charAt(0).toUpperCase()}${what[about].slice(1)}`
    : `${project}: ${what[about]}`;

const small: Readonly<Record<About, { readonly says: string; readonly button: string }>> = {
  asks: { says: "needs you.", button: "Open it" },
  paused: { says: "stopped and waits for you.", button: "Open it" },
  finished: { says: "finished. The receipt is ready.", button: "See the receipt" },
};

/** What the app's small message says and what is on its button. Only there the work is named. */
export function wordsInApp(about: About, { title }: WorkRow) {
  const { says, button } = small[about];
  return { title: `“${showSentence(title)}” ${says}`, button };
}

// The last thing that happened was the answer of the person: only the question was done since.
const endedByAnswer = ({ doneWhenAsked }: Seen, { stepsDone }: WorkRow) =>
  doneWhenAsked !== null && stepsDone <= doneWhenAsked + 1;

function newsIn(before: Seen, row: WorkRow): About | null {
  // By their ids: one may be answered just as the next arrives, so that their number stays.
  if (row.requestIds.some((id) => !before.requestIds.includes(id))) return "asks";
  // By run, for the same reason: with two paths one can pause while the other is paused.
  if (row.pausedRunIds.some((id) => !before.pausedRunIds.includes(id))) return "paused";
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
  return about === null ? null : { about, title: titleFor(about, project), body: "" };
}

/** Whether what a notice said is still so. A request answered elsewhere no longer waits. */
export function stillHolds(about: About, row: WorkRow): boolean {
  if (row.archived) return false;
  if (about === "asks") return row.requests > 0;
  return about === "paused" ? row.pausedRunIds.length > 0 : row.state === "done";
}

/** What to remember of a row for the next time, after what was seen `before`. */
export function seenOf(row: WorkRow, before?: Seen): Seen {
  const { requestIds, pausedRunIds, state, stepsDone, chats } = row;
  // An agent that asked goes on to work after the answer, so the end is not the person's doing.
  const agentAsks = chats.some((chat) => chat.state === "needsYou");
  const waits = agentAsks ? null : stepsDone;
  const doneWhenAsked = requestIds.length > 0 ? waits : (before?.doneWhenAsked ?? null);
  return { requestIds, pausedRunIds, state, doneWhenAsked };
}

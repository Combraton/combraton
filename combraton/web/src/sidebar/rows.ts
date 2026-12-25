// Which work the sidebar shows, and in what words.
import type { WorkRow, WorkState } from "@combraton/drawing/views";

import { type StateLook, workLook } from "../parts/state-word.tsx";

/** The work to list: archived work is left out, and what changed last comes first. */
export const shownRows = (rows: readonly WorkRow[]): readonly WorkRow[] =>
  rows.filter((row) => !row.archived).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** Work can be archived while no run of it goes on and no agent draws it. */
export const canArchive = (state: WorkState): boolean =>
  state === "draft" || state === "couldNotDraw" || state === "done" || state === "ended";

/** How many questions and permissions wait, and the work that has waited longest. */
export interface Waiting {
  readonly count: number;
  readonly first: WorkRow;
}

/** What waits for the person in all work together, or `null` when nothing does. */
export function waitingForYou(rows: readonly WorkRow[]): Waiting | null {
  const waiting = shownRows(rows).filter((row) => row.requests > 0);
  const first = waiting.at(-1);
  if (first === undefined) return null;
  return { first, count: waiting.reduce((count, row) => count + row.requests, 0) };
}

/** The work and step a chat belongs to and how that step is, or `null` for a normal chat. */
export function workOfChat(rows: readonly WorkRow[], chatId: string) {
  for (const { workId, chats } of rows) {
    const chat = chats.find((one) => one.chatId === chatId);
    if (chat) return { workId, stepId: chat.stepId, state: chat.state };
  }
  return null;
}

/**
 * The drawing that was made from a chat and has not run yet, or `null`. The first step that the
 * person adds to a chat makes one, and the next goes into the same.
 */
export const draftOfChat = (rows: readonly WorkRow[], chatId: string): string | null =>
  shownRows(rows).find(
    ({ state, chats }) =>
      state === "draft" && chats.some((one) => one.chatId === chatId && one.stepId !== null),
  )?.workId ?? null;

/** The second line of a row: how far it is. A drawing that never ran has no steps done to count. */
export function progressWords({ state, steps, stepsDone }: WorkRow): string | null {
  if (state === "drawing" || state === "couldNotDraw") return null;
  if (state === "draft") return steps === 1 ? "1 step" : `${steps} steps`;
  return `${stepsDone} of ${steps} ${steps === 1 ? "step" : "steps"}`;
}

/** Whether a piece of work stands still until the person does something. */
export const waitsForPerson = ({ archived, requests, pausedRunIds }: WorkRow): boolean =>
  !archived && (requests > 0 || pausedRunIds.length > 0);

/** The state of a row in a word. More than one open question is counted. */
export const rowLook = ({ state, requests }: WorkRow): StateLook => {
  if (requests < 2) return workLook(state);
  const look = workLook("needsYou");
  return { ...look, word: `${look.word} (${requests})` };
};

/** Whether nothing more happens in a piece of work unless the person asks for more. */
export const isOver = ({ state }: WorkRow): boolean => state === "done" || state === "ended";

/** How many finished rows of a list stay in view. Older ones are folded away. */
const finishedInView = 5;

/** What a list needs to know of a row, to put it in its place. */
export interface ListedRow {
  readonly at: string;
  readonly finished: boolean;
  /** Whether it is on screen now. */
  readonly open: boolean;
}

/** The rows with the newest on top. */
export const newestFirst = <Row extends ListedRow>(rows: readonly Row[]): readonly Row[] =>
  rows.toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));

/**
 * The rows to show at once, and the earlier ones behind one button, so that what is below stays in
 * reach. A row that is not finished, and the one on screen, is never folded away.
 */
export function splitRows<Row extends ListedRow>(rows: readonly Row[]) {
  let finished = 0;
  const recent: Row[] = [];
  const earlier: Row[] = [];
  for (const row of newestFirst(rows)) {
    if (row.finished) finished += 1;
    (row.finished && finished > finishedInView && !row.open ? earlier : recent).push(row);
  }
  return { recent, earlier };
}

// Which work the sidebar shows, and in what words.
import type { WorkRow } from "@combraton/drawing/views";

/** The work to list: archived work is left out, and what changed last comes first. */
export const shownRows = (rows: readonly WorkRow[]): readonly WorkRow[] =>
  rows.filter((row) => !row.archived).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));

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

/** The work and step a chat belongs to, or `null` for a normal chat. */
export function workOfChat(rows: readonly WorkRow[], chatId: string) {
  for (const { workId, chats } of rows) {
    const chat = chats.find((one) => one.chatId === chatId);
    if (chat) return { workId, stepId: chat.stepId };
  }
  return null;
}

/** The second line of a row: how far it is. A drawing that never ran has no steps done to count. */
export function progressWords({ state, steps, stepsDone }: WorkRow): string | null {
  if (state === "drawing" || state === "couldNotDraw") return null;
  if (state === "draft") return steps === 1 ? "1 step" : `${steps} steps`;
  return `${stepsDone} of ${steps} ${steps === 1 ? "step" : "steps"}`;
}

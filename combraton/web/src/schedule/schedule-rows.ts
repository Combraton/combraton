// What a list says of a schedule in a few words, and in which order the page of all of them has them.
import type { ScheduleView, WhyPaused, WorkRow, WorkState } from "@combraton/drawing/views";

import type { Calls } from "../calls.ts";
import type { StateLook } from "../parts/state-word.tsx";
import { rowLook, waitsForPerson } from "../sidebar/rows.ts";
import { timeLook } from "./last-times.ts";
import { isStuck, momentWords, stillAhead, zoneWords } from "./schedule-words.ts";

/** One schedule of any computer, as the page of all of them wants it. */
export interface OneSchedule {
  /** Names it among those of all computers. */
  readonly key: string;
  readonly workId: string;
  readonly title: string;
  readonly project: string;
  /** Its computer, or `null` while all of them are on the one that the page belongs to. */
  readonly computer: string | null;
  readonly connected: boolean;
  /** Of the work: whether it ran yet, and whether a run is open. */
  readonly state: WorkState;
  /** What its open run says while it waits for the person: see `needsOf`. */
  readonly needs: string | null;
  readonly schedule: ScheduleView;
  /** The calls of its own server. */
  readonly calls: Calls;
}

const pausedWords: Readonly<Record<WhyPaused, string>> = {
  // "Paused" alone is the word of a run that stands still.
  you: "Schedule paused",
  drawingChanged: "Paused, the drawing changed",
  folderSetupChanged: "Paused, the folder setup changed",
  archived: "Paused, it was archived",
  cannotStart: "Paused, it could not start",
};

/** What the sidebar says below a work with a schedule while nothing goes on in it. */
export interface RestLine {
  /** What went wrong the last time, which nobody may miss. `null` when nothing did. */
  readonly look: StateLook | null;
  readonly words: string;
}

function wordsOf({ paused, nextAt: at, zone }: ScheduleView, now: number): string | null {
  if (paused !== null) return pausedWords[paused.why];
  const nextAt = stillAhead(at, now);
  if (nextAt === null) return null;
  return `Next: ${momentWords(nextAt, now, zone)}${zoneWords(zone, now)}`;
}

function wentWrong(row: WorkRow, { paused, lastTimes }: ScheduleView): StateLook | null {
  if (row.state === "ended") return rowLook(row);
  const [last] = lastTimes;
  // Why it paused is said already, and that can be the time that was refused.
  if (last === undefined || paused !== null) return null;
  return last.state === "refused" || last.state === "missed" ? timeLook(last) : null;
}

/** `null` where the state of the work says more, and where the next time is over: the row is old then. */
export function restLine(row: WorkRow, now: number): RestLine | null {
  const { state, requests, schedule } = row;
  const isAtRest = state === "draft" || state === "done" || state === "ended";
  if (schedule === undefined || !isAtRest || requests > 0) return null;
  const words = wordsOf(schedule, now);
  return words === null ? null : { look: wentWrong(row, schedule), words };
}

/**
 * The words of a run that is open and stands still until the person does something, else `null`. It
 * is more urgent than what became of a due time, and one that is skipped because of it is no news.
 */
export const needsOf = (row: WorkRow): string | null =>
  waitsForPerson(row) && (row.state === "needsYou" || row.state === "paused") ? row.now : null;

function rankOf(schedule: ScheduleView): number {
  const { paused } = schedule;
  if (paused === null) return isStuck(schedule) ? 0 : 1;
  return paused.why === "you" ? 2 : 0;
}

/** First what starts nothing by itself, then what starts next, and at the end what the person paused. */
export const inOrder = <One extends { readonly schedule: ScheduleView }>(
  all: readonly One[],
): readonly One[] =>
  all.toSorted(
    ({ schedule: a }, { schedule: b }) =>
      rankOf(a) - rankOf(b) ||
      Date.parse(a.nextAt ?? a.agreedAt) - Date.parse(b.nextAt ?? b.agreedAt),
  );

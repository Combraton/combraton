// What a list says of a schedule in a few words, and in which order the page of all of them has them.
import type { ScheduleView, WhyPaused, WorkRow } from "@combraton/drawing/views";

import type { Calls } from "../calls.ts";
import { momentWords, zoneWords } from "./schedule-words.ts";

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

/**
 * The line of a work in the sidebar while nothing goes on in it. `null` where its state says more, and
 * where the next time is over: the row is old then.
 */
export function restWords({ state, requests, schedule }: WorkRow, now: number): string | null {
  const isAtRest = state === "draft" || state === "done" || state === "ended";
  if (schedule === undefined || !isAtRest || requests > 0) return null;
  const { paused, nextAt, zone } = schedule;
  if (paused !== null) return pausedWords[paused.why];
  if (nextAt === null || Date.parse(nextAt) < now) return null;
  return `Next: ${momentWords(nextAt, now, zone)}${zoneWords(zone, now)}`;
}

const rankOf = ({ paused }: ScheduleView): number =>
  paused === null ? 1 : paused.why === "you" ? 2 : 0;

/** First what paused itself, then what starts next, and at the end what the person paused. */
export const inOrder = <One extends { readonly schedule: ScheduleView }>(
  all: readonly One[],
): readonly One[] =>
  all.toSorted(
    ({ schedule: a }, { schedule: b }) =>
      rankOf(a) - rankOf(b) ||
      Date.parse(a.nextAt ?? a.agreedAt) - Date.parse(b.nextAt ?? b.agreedAt),
  );

// What a line under "The last times" says, and what a question says of them. The reason is always the
// sentence of the server: the page does not know why nothing started.
import { capital } from "@combraton/drawing";
import type { DueTime, RunView, ScheduleView } from "@combraton/drawing/views";

import { type StateLook, workLook } from "../parts/state-word.tsx";
import { counted } from "../receipt/words.ts";
import { momentWords, zoneWords } from "./schedule-words.ts";

/** One due time that is over, in words. */
export interface TimeLine {
  /** "Today, 09:00", by the clock of the computer that starts it. */
  readonly when: string;
  readonly look: StateLook;
  readonly text: string;
  /** Where its button leads: to what waits for the person, or to what came out. */
  readonly leadsTo: "answer" | "result" | null;
}

type Clock = { readonly now: number; readonly zone: string };

const quiet = (word: string): StateLook => ({ word, tone: "quiet" });

/** Whether a run started at this time. One that the limit ended can go on as a new path. */
export const isStart = ({ state }: DueTime): boolean =>
  state === "started" || state === "stoppedAtLimit";

/** The path of that run which goes on, or is in the folder, and else the one that the schedule started. */
export function pathToShow(runs: readonly RunView[], runId: string | null): RunView | undefined {
  const own = runs.find((run) => run.runId === runId);
  if (own === undefined || own.endedAt === null) return own;
  const others = runs.filter(({ branchedFrom }) => branchedFrom?.runId === runId);
  const isIn = ({ mergedAt }: RunView) => mergedAt !== null;
  return others.find(({ endedAt }) => endedAt === null) ?? [own, ...others].find(isIn) ?? own;
}

// Whether its changes are in the folder of the project. Of a run without changes there is nothing to say.
function folderWords({ mergedAt, steps }: RunView): string {
  if (mergedAt !== null) return " In your folder.";
  const hasChanges = steps.some(({ changedFiles = 0 }) => changedFiles > 0);
  return hasChanges ? " Not in your folder." : "";
}

/** What became of a due time, in a word. `live` is its run as the page follows it. */
export function timeLook({ state, count, run }: DueTime, live?: RunView): StateLook {
  if (state === "missed") return quiet(count === 1 ? "Missed" : `Missed ${count} times`);
  if (state === "skipped") return quiet("Skipped");
  if (state === "refused") return { word: "Did not start", tone: "failed" };
  if (state === "stoppedAtLimit") return quiet("Stopped at its limit");
  return run === null ? quiet("Started") : workLook(live?.state ?? run.state);
}

function textOf(time: DueTime, live: RunView | undefined, { now, zone }: Clock): string {
  const { state, text, count, since, run } = time;
  if (state === "missed") {
    if (count === 1) return `${text} It was not made up for.`;
    const first = capital(momentWords(since, now, zone));
    return `The first one: ${first}. ${text} They were not made up for.`;
  }
  // The sentence about a skipped time names the run already that was open then.
  if (state === "skipped" || run === null) return text;
  const [asked] = live?.requests ?? [];
  if (asked) return `Run ${run.number} asks: “${asked.title}”`;
  const said = `Run ${run.number}. ${text}`;
  return live?.state === "done" ? `${said}${folderWords(live)}` : said;
}

/**
 * Where a question comes from, for somebody who was not there when its run began, and what the schedule
 * leaves out meanwhile. `runIds` are the paths of that run. `null` when the schedule has no part in it.
 */
export function originWords(
  { lastTimes, skipped, zone }: ScheduleView,
  runIds: readonly string[],
  now: number,
  own?: string,
): string | null {
  const start = lastTimes.find(
    (time) => isStart(time) && time.run !== null && runIds.includes(time.run.runId),
  );
  const times = `skipped ${counted(skipped, "time")}`;
  const why = "because this run is still open.";
  if (start === undefined) return skipped === 0 ? null : `The schedule ${times}, ${why}`;
  const when = `${momentWords(start.dueAt, now, zone)}${zoneWords(zone, now, own)}`;
  const started = `The schedule started this run: ${when}.`;
  return skipped === 0 ? started : `${started} It ${times} since then, ${why}`;
}

/** `live` is its run as the page follows it. Of an older run the page knows only what the server says here. */
export function lineOf(time: DueTime, live: RunView | undefined, clock: Clock): TimeLine {
  const isOwn = isStart(time);
  const asks = live !== undefined && live.requests.length > 0;
  const state = live?.state ?? time.run?.state;
  const isOver = state === "done" || state === "ended";
  return {
    when: capital(momentWords(time.dueAt, clock.now, clock.zone)),
    look: timeLook(time, live),
    text: textOf(time, live, clock),
    leadsTo: !isOwn ? null : asks ? "answer" : isOver ? "result" : null,
  };
}

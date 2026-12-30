// What a line under "The last times" says. The reason is always the sentence of the server: the page
// does not know why nothing started.
import { capital } from "@combraton/drawing";
import type { DueTime, RunView } from "@combraton/drawing/views";

import { type StateLook, workLook } from "../parts/state-word.tsx";
import { momentWords } from "./schedule-words.ts";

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
  if (live?.state !== "done") return said;
  return `${said} ${live.mergedAt === null ? "Not in your folder." : "In your folder."}`;
}

/** `live` is its run as the page follows it. An older run is not on the page, so nothing leads there. */
export function lineOf(time: DueTime, live: RunView | undefined, clock: Clock): TimeLine {
  const isOwn = time.state === "started" || time.state === "stoppedAtLimit";
  const asks = live !== undefined && live.requests.length > 0;
  const isOver = live !== undefined && live.endedAt !== null;
  return {
    when: capital(momentWords(time.dueAt, clock.now, clock.zone)),
    look: timeLook(time, live),
    text: textOf(time, live, clock),
    leadsTo: !isOwn ? null : asks ? "answer" : isOver ? "result" : null,
  };
}

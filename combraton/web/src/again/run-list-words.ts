// What the list of runs, the head and the line over an old run say of one run.
import { quoted, stepOrder } from "@combraton/drawing";
import type { PathInList, RunInList, RunView } from "@combraton/drawing/views";

import { type StateLook, workLook } from "../parts/state-word.tsx";
import { pathNames, thePath } from "../receipt/words.ts";
import { dayWords } from "../sidebar/time-words.ts";
import { momentOf } from "../step/times.ts";
import { listedRun } from "./all-runs.ts";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "Today, 14:02", or empty for no real time. */
export const whenWords = (at: string, now: number): string =>
  momentOf(at) === null ? "" : `${dayWords(at, now)}, ${clock.format(Date.parse(at))}`;

/** "Run 4", and which path of it where it has two. */
export const runName = ({ number, paths }: RunInList, { path }: Pick<PathInList, "path">) =>
  paths.length === 1 ? `Run ${number}` : `Run ${number}, ${pathNames[path].toLowerCase()}`;

/** What a sentence calls a run: "run 4" or "the new path of run 4". Without the list it has no number. */
export function sourceName(
  list: readonly RunInList[] | null,
  { runId, path }: Pick<RunView, "runId" | "path">,
): string {
  const run = listedRun(list, runId);
  if (run === undefined) return "the old run";
  return run.paths.length === 1 ? `run ${run.number}` : `${thePath[path]} of run ${run.number}`;
}

/** How a run stands. One that is over without a good end failed at a step, or was stopped. */
export function runLook(
  { state, failedStep }: Pick<PathInList, "state" | "failedStep">,
  live: Pick<RunView, "requests"> | undefined,
): StateLook {
  if (state === "ended") return workLook(failedStep === undefined ? "stopped" : "failed");
  if (state === "done") return workLook("done");
  return workLook((live?.requests.length ?? 0) > 0 ? "needsYou" : state);
}

/**
 * Who started it, where the server knows it. Only a person starts from a step, and only the schedule
 * has a due time. Everything else can have been the person or a program, so nothing is said. The step
 * is named as it was in that run, where the server says so: it can have another name now.
 */
export function startedWords({ from, dueAt }: Pick<RunInList, "from" | "dueAt">): string | null {
  if (dueAt !== undefined) return "Started on schedule";
  if (from === undefined) return null;
  const name = from.stepName?.trim() ?? "";
  return `Started by you, from ${name === "" ? "a step" : quoted(name)} of run ${from.number}`;
}

/** Whether its changes are in the person's folder. */
export function folderWords({ changes, mergedAt, endedAt }: PathInList, now: number): string {
  if (changes === "nothingChanged") return "Nothing to merge";
  if (changes === "removed") return "Not in your folder, and its copy was removed";
  // Its receipt was never made, or its merge was cut off. While it works, nothing of it is there.
  if (changes === "unknown" && endedAt !== null) {
    return "Nobody can tell whether it has changes that are not in your folder";
  }
  if (changes !== "inYourFolder") return "Not in your folder";
  const since = whenWords(mergedAt ?? "", now).replace("Today, ", "");
  return since === "" ? "In your folder" : `In your folder since ${since}`;
}

/** What the head says of a run where its work has more than one. `words` say how it stands. */
export function numberedWords(
  { number, paths }: RunInList,
  { runId, workflow, endedAt }: Pick<RunView, "runId" | "workflow" | "endedAt">,
  words: string,
): string {
  if (endedAt === null) return `Run ${number}. ${words}`;
  const failed = paths.find((path) => path.runId === runId)?.failedStep;
  const at = failed === undefined ? -1 : stepOrder(workflow).indexOf(failed);
  if (at !== -1) return `Run ${number}, failed at step ${at + 1}`;
  return `Run ${number}, ${words.charAt(0).toLowerCase()}${words.slice(1)}`;
}

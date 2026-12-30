// The work as the page shows it: with its newest run, or with an old one that somebody opened.
import type { CallError, WorkView } from "@combraton/drawing/views";
import { useCallback, useMemo } from "react";

import { useCalls } from "../calls.ts";
import type { WorkPlace } from "../host.ts";
import { useAnswer } from "../use-answer.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { workWithoutKeys } from "../work/work-without-keys.ts";
import { type AllRuns, isOldRun, listedRun } from "./all-runs.ts";

/** What stands under the header. */
export interface ShownWork {
  readonly work: WorkView;
  /** The old run that was asked for, or `null` for the work of now. */
  readonly oldId: string | null;
  /** Why the run that was asked for is not there: still on its way, or a problem. `null` once it is. */
  readonly waits: "looking" | CallError | null;
}

// These ask about the work as it is now, wherever the person comes from.
const pagesOfNow: readonly WorkPlace["page"][] = ["needsYou", "again"];

const nothing = { runs: [] };

/** Asks for an old run when the place names one. A run that nobody knows is left to the page. */
export function useShownWork(
  { work, place, plainChat }: Pick<WorkScreenProps, "work" | "place" | "plainChat">,
  all: AllRuns,
): ShownWork {
  const { showRun } = useCalls();
  const { page, runId } = place;
  const isElsewhere =
    runId !== null &&
    plainChat === null &&
    work.runs.length > 0 &&
    !pagesOfNow.includes(page) &&
    work.runs.every((run) => run.runId !== runId);
  const oldId = isElsewhere && isOldRun(all, runId) ? runId : null;
  const ask = useCallback(
    () => (oldId === null ? Promise.resolve(nothing) : showRun({ runId: oldId })),
    [showRun, oldId],
  );
  // What can still change of an old run is where its files are, and the list says that too.
  const news = `${JSON.stringify(listedRun(all.list, oldId ?? ""))} ${all.times}`;
  const { value, problem } = useAnswer(ask, news);
  const runs = oldId === null ? null : (value?.runs ?? null);
  const old = useMemo(
    () => (runs === null ? null : workWithoutKeys({ ...work, runs })),
    [work, runs],
  );
  if (old !== null) return { work: old, oldId, waits: null };
  if (oldId !== null) return { work, oldId, waits: problem ?? "looking" };
  const waits = isElsewhere && all.list === null ? (all.problem ?? "looking") : null;
  return { work, oldId, waits };
}

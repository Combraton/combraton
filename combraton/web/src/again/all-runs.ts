// All runs of the work on the page, asked once for the tab, the head, and an old run on the screen.
import type { CallError, RunInList, WorkView } from "@combraton/drawing/views";
import { createContext, use, useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { useAnswer } from "../use-answer.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";

/** What the page knows of all runs. */
export interface AllRuns {
  /** Every run, the newest first. `null` until the server has said it. */
  readonly list: readonly RunInList[] | null;
  readonly problem: CallError | null;
  /** The work with its newest run, also while an old one is on the screen. `null` on no page of a work. */
  readonly now: WorkView | null;
  /** Counts how often `refresh` was called. */
  readonly times: number;
  /** Asks again, after something that the server does not tell by itself, such as an old run merged. */
  readonly refresh: () => void;
}

/** Set around everything on the page of a work. */
export const AllRunsContext = createContext<AllRuns>({
  list: null,
  problem: null,
  now: null,
  times: 0,
  refresh: () => undefined,
});

/** All runs of the work on this page. */
export const useAllRuns = (): AllRuns => use(AllRunsContext);

const noRuns = { runs: [] };

/** Asks for the list, and again whenever a run of now begins, ends, or goes into the folder. */
export function useListOfRuns({
  work,
  plainChat,
}: Pick<WorkScreenProps, "work" | "plainChat">): AllRuns {
  const { listRuns } = useCalls();
  const { workId, runs } = work;
  const hasRun = plainChat === null && runs.length > 0;
  const [times, setTimes] = useState(0);
  const ask = useCallback(
    () => (hasRun ? listRuns({ workId }) : Promise.resolve(noRuns)),
    [listRuns, workId, hasRun],
  );
  const news = runs.map((run) => [run.runId, run.state, run.mergedAt, run.folderRemoved].join());
  const { value, problem } = useAnswer(ask, `${news.join(" ")} ${times}`);
  const refresh = useCallback(() => setTimes((count) => count + 1), []);
  return { list: value?.runs ?? null, problem, now: work, times, refresh };
}

/** The run of the list that this one is, or that this one is a path of. */
export const listedRun = (
  list: readonly RunInList[] | null,
  runId: string | undefined,
): RunInList | undefined => list?.find(({ paths }) => paths.some((path) => path.runId === runId));

/** "run 5". One that has just begun has no number here yet. */
export function newestName({ list, now }: AllRuns): string {
  const number = listedRun(list, now?.runs.at(-1)?.runId)?.number;
  return number === undefined ? "the newest run" : `run ${number}`;
}

/** Whether the page shows this run although a newer one is there. */
export const isOldRun = ({ list, now }: AllRuns, runId: string): boolean =>
  now !== null &&
  now.runs.every((run) => run.runId !== runId) &&
  listedRun(list, runId) !== undefined;

/** The same, for a screen that asks nothing else. A new path can only leave a run that is not old. */
export function useIsOld(runId: string | undefined): boolean {
  const all = useAllRuns();
  return runId !== undefined && isOldRun(all, runId);
}

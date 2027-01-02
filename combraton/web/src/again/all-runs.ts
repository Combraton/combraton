// oxlint-disable effecttsgo/global-timers -- a screen that asks again after a moment, with no Effect runtime
// All runs of the work on the page, asked once for the tab, the head, and an old run on the screen.
import type { CallError, RunInList, WorkView } from "@combraton/drawing/views";
import { createContext, use, useCallback, useEffect, useRef, useState } from "react";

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

const PAUSE = 5000;
const MOST_TIMES = 6;

/** Whether a path of the newest run is over, and nobody could tell where its changed files are. */
const isOpen = (list: readonly RunInList[] | undefined): boolean =>
  list?.[0]?.paths.some(({ endedAt, changes }) => endedAt !== null && changes === "unknown") ??
  false;

/**
 * Asks again a moment after each answer that left something open: in a slow folder the server needs
 * longer than it lets the page wait, and does not say when it is done. Sometimes nobody will ever
 * know, so it gives up until there is news.
 */
function useAsksAgain(leftOpen: boolean, news: string, ask: () => void): void {
  const asked = useRef({ news, times: 0 });
  useEffect(() => {
    if (asked.current.news !== news) asked.current = { news, times: 0 };
    if (!leftOpen || asked.current.times >= MOST_TIMES) return undefined;
    const timer = setTimeout(() => {
      asked.current.times += 1;
      ask();
    }, PAUSE);
    return () => clearTimeout(timer);
  }, [leftOpen, news, ask]);
}

/**
 * Asks for the list, and again whenever a run of now begins, ends, or goes into the folder, and for a
 * while when the server cannot tell yet where the changes of the newest run are.
 */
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
  const news = runs
    .map((run) => [run.runId, run.state, run.mergedAt, run.folderRemoved].join())
    .join(" ");
  const [looks, setLooks] = useState(0);
  const question = `${news} ${times} ${looks}`;
  const { value, problem, to } = useAnswer(ask, question);
  const lookAgain = useCallback(() => setLooks((count) => count + 1), []);
  useAsksAgain(to === question && isOpen(value?.runs), news, lookAgain);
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

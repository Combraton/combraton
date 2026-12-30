// What came out of a run, asked once for the tab, its foot and the receipt, and kept while the page is.
import type { RunResult, RunView } from "@combraton/drawing/views";

import { type Calls, useCalls } from "../calls.ts";
import { type Followed, type Follower, follower, useFollowed } from "../files/follower.ts";
import { type KeptOpen, keptOpen } from "../files/kept-open.ts";
import { newsOf } from "../receipt/words.ts";

/** The parts of a result that open: the whole answer, and all that was not checked. */
export type ResultPart = "answer" | "notChecked";

interface KeptResult {
  readonly result: Follower<RunResult>;
  /** Which `ResultPart` the person opened. */
  readonly open: KeptOpen;
}

const kept = new WeakMap<Calls["runResult"], Map<string, KeptResult>>();

/** What is kept of the result of this run. */
export function useKeptResult(runId: string): KeptResult {
  const { runResult } = useCalls();
  const runs = kept.get(runResult) ?? new Map<string, KeptResult>();
  kept.set(runResult, runs);
  const own = runs.get(runId) ?? {
    result: follower(() => runResult({ runId })),
    open: keptOpen(),
  };
  runs.set(runId, own);
  return own;
}

/** The result of a run, asked for again when the run has news. */
export const useResult = (run: RunView): Followed<RunResult> =>
  useFollowed(useKeptResult(run.runId).result, newsOf(run));

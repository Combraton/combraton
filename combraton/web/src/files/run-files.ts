// What the page knows of the changed files of a run, for as long as it is open.
import type { RunFileLines, RunFiles, RunView } from "@combraton/drawing/views";

import { type Calls, useCalls } from "../calls.ts";
import { newsOf } from "../receipt/words.ts";
import { type Followed, type Follower, follower, useFollowed } from "./follower.ts";
import { type KeptOpen, keptOpen } from "./kept-open.ts";

/** The files of one run. A list that opens again is as the person left it. */
export interface KeptFiles {
  readonly list: Follower<RunFiles>;
  /** The lines of one file, which are asked for only once somebody opens it. */
  readonly linesOf: (path: string) => Follower<RunFileLines>;
  readonly open: KeptOpen;
}

const kept = new WeakMap<Calls["runFiles"], Map<string, KeptFiles>>();

function make({ runFiles, runFileLines }: Calls, runId: string): KeptFiles {
  const lines = new Map<string, Follower<RunFileLines>>();
  return {
    list: follower(() => runFiles({ runId })),
    linesOf: (path) => {
      const ask = () => runFileLines({ runId, path, stepId: null, round: null });
      const own = lines.get(path) ?? follower(ask);
      lines.set(path, own);
      return own;
    },
    open: keptOpen(),
  };
}

/** What is kept of this run. */
export function useKeptFiles(runId: string): KeptFiles {
  const calls = useCalls();
  const runs = kept.get(calls.runFiles) ?? new Map<string, KeptFiles>();
  kept.set(calls.runFiles, runs);
  const own = runs.get(runId) ?? make(calls, runId);
  runs.set(runId, own);
  return own;
}

/** The files of a run, asked for again when the server says that they changed. */
export function useRunFiles(run: RunView): Followed<RunFiles> {
  const news = [run.filesNews, newsOf(run), run.folderRemoved].join();
  return useFollowed(useKeptFiles(run.runId).list, news);
}

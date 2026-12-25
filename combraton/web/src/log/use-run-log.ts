import type { RunLog, RunView } from "@combraton/drawing/views";
import { useCallback } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { newsOf } from "../receipt/words.ts";
import { type Answered, useAnswer } from "../use-answer.ts";

// The last answer for each run, for as long as the page is open.
const logs = new WeakMap<Calls["runLog"], Map<string, RunLog>>();
const lastOf = (runLog: Calls["runLog"], runId: string) => logs.get(runLog)?.get(runId) ?? null;

async function askAndKeep(runLog: Calls["runLog"], runId: string): Promise<RunLog> {
  const log = await runLog({ runId });
  logs.set(runLog, new Map(logs.get(runLog)).set(runId, log));
  return log;
}

/**
 * What the log of a run tells besides its chats. It is asked again when a step begins or ends, when
 * the person has answered, and each time `tries` grows. A list that opens again begins with the last
 * answer, so that it does not grow under the eyes of the person.
 */
export function useRunLog(run: RunView, tries = 0): Answered<RunLog> {
  const { runLog } = useCalls();
  const { runId, requests, pause } = run;
  const ask = useCallback(() => askAndKeep(runLog, runId), [runLog, runId]);
  const open = requests.map(({ requestId }) => requestId).join();
  const started = run.steps.map(({ startedAt, endedAt }) => `${startedAt} ${endedAt}`).join();
  const answered = useAnswer(ask, [newsOf(run), started, open, pause?.why, tries].join());
  return answered.value ? answered : { ...answered, value: lastOf(runLog, runId) };
}

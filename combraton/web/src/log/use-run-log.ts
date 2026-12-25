import type { RunLog, RunView } from "@combraton/drawing/views";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { newsOf } from "../receipt/words.ts";
import { type Answered, useAnswer } from "../use-answer.ts";

/**
 * What the log of a run tells besides its chats. It is asked again when a step begins or ends, when
 * the person has answered, and each time `tries` grows.
 */
export function useRunLog(run: RunView, tries = 0): Answered<RunLog> {
  const { runLog } = useCalls();
  const { runId, requests, pause } = run;
  const ask = useCallback(() => runLog({ runId }), [runLog, runId]);
  const open = requests.map(({ requestId }) => requestId).join();
  const started = run.steps.map(({ startedAt, endedAt }) => `${startedAt} ${endedAt}`).join();
  return useAnswer(ask, [newsOf(run), started, open, pause?.why, tries].join());
}

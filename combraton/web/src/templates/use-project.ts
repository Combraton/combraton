// One question to the server for the two parts at the end of the page of templates.
import { useCallback, useMemo, useState } from "react";

import { useCalls } from "../calls.ts";
import { setupSaved } from "../setup/setup-editor.tsx";
import { useAnswer } from "../use-answer.ts";
import { rulesSaved } from "./drawing-rules.tsx";

// Those who ask in the same moment share one call. Whoever asks later may have waited for a save, and
// needs what the server says after it.
function atOnce<Value>(ask: () => Promise<Value>): () => Promise<Value> {
  let now: Promise<Value> | null = null;
  return () => {
    if (now === null) {
      now = ask();
      // oxlint-disable-next-line effecttsgo/global-timers -- Plain screens with no Effect runtime.
      setTimeout(() => {
        now = null;
      }, 0);
    }
    return now;
  };
}

/** What the server says of a project, for both parts. Each waits only for its own save. */
export function useProject(projectId: string) {
  const { getProject } = useCalls();
  const [tries, setTries] = useState(0);
  const askOnce = useMemo(() => atOnce(() => getProject({ projectId })), [getProject, projectId]);
  const askRules = useCallback(() => rulesSaved(projectId).then(askOnce), [askOnce, projectId]);
  const askSetup = useCallback(() => setupSaved(projectId).then(askOnce), [askOnce, projectId]);
  const rules = useAnswer(askRules, String(tries));
  const setup = useAnswer(askSetup, String(tries));
  const problem = rules.problem ?? setup.problem;
  return { rules, setup, problem, onAgain: () => setTries((now) => now + 1) };
}

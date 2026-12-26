// One question to the server for the two parts at the end of the page of templates.
import { useMemo, useState } from "react";

import { useCalls } from "../calls.ts";
import { setupSaved } from "../setup/setup-editor.tsx";
import { useAnswer } from "../use-answer.ts";
import { rulesSaved } from "./drawing-rules.tsx";

// Those who ask in the same moment share one call.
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

/**
 * What the server says of a project, for both parts. Each waits only for its own save, and then asks
 * for itself: a call that the other part has sent before may be older than the save.
 */
export function useProject(projectId: string) {
  const { getProject } = useCalls();
  const [tries, setTries] = useState(0);
  const { askRules, askSetup } = useMemo(() => {
    const ask = () => getProject({ projectId });
    const askOnce = atOnce(ask);
    const after = (saved: Promise<boolean>) => saved.then((waited) => (waited ? ask() : askOnce()));
    return {
      askRules: () => after(rulesSaved(projectId)),
      askSetup: () => after(setupSaved(projectId)),
    };
  }, [getProject, projectId]);
  const rules = useAnswer(askRules, String(tries));
  const setup = useAnswer(askSetup, String(tries));
  const problem = rules.problem ?? setup.problem;
  return { rules, setup, problem, onAgain: () => setTries((now) => now + 1) };
}

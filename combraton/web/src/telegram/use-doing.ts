import type { CallError } from "@combraton/drawing/views";
import { useState } from "react";

import { asCallError } from "../problems.ts";

/** One call at a time, and why the last one failed. */
export function useDoing() {
  const [doing, setDoing] = useState(false);
  const [problem, setProblem] = useState<CallError | null>(null);
  const run = <Answer>(call: () => Promise<Answer>, onDone?: (answer: Answer) => void) => {
    setDoing(true);
    setProblem(null);
    void call()
      .then(onDone, (error: unknown) => setProblem(asCallError(error)))
      .finally(() => setDoing(false));
  };
  return { doing, problem, run };
}

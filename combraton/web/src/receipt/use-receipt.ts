import type { Receipt, RunView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { type Answered, useAnswer } from "../use-answer.ts";
import { newsOf } from "./words.ts";

/** The receipt of a run, asked again when the run has news. `again` asks once more after a failure. */
export function useReceipt(run: RunView): Answered<Receipt> & { readonly again: () => void } {
  const { receipt } = useCalls();
  const { runId } = run;
  const ask = useCallback(() => receipt({ runId }), [receipt, runId]);
  const [tries, setTries] = useState(0);
  const answered = useAnswer(ask, `${newsOf(run)} ${tries}`);
  return { ...answered, again: () => setTries(tries + 1) };
}

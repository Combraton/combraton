import type { CallError } from "@combraton/drawing/views";
import { use, useEffect, useRef, useState } from "react";

import { ConnectedContext } from "./calls.ts";
import { asCallError } from "./problems.ts";

/**
 * What a screen knows about a call with one answer. Both are `null` while it waits. When it was
 * asked again and that failed, `value` is still the answer from before.
 */
export interface Answered<Value> {
  readonly value: Value | null;
  readonly problem: CallError | null;
}

/** Counts up when the connection is back and there is a problem that it may have been the cause of. */
function useComesBack(problem: CallError | null): number {
  const isConnected = use(ConnectedContext);
  const wasLost = useRef(false);
  const [times, setTimes] = useState(0);
  useEffect(() => {
    if (!isConnected) wasLost.current = true;
    else if (wasLost.current && problem !== null) {
      wasLost.current = false;
      setTimes((count) => count + 1);
    }
  }, [isConnected, problem]);
  return times;
}

/**
 * Asks once when the screen opens, and again when `ask` is another function, when there is `news`, or
 * after a problem when the connection is back. The old answer stays on screen until the new one is here.
 */
export function useAnswer<Value>(ask: () => Promise<Value>, news = ""): Answered<Value> {
  const [last, setLast] = useState<
    Answered<Value> & { readonly ask: () => Promise<Value>; readonly why: string }
  >();
  const comesBack = useComesBack(last?.ask === ask ? last.problem : null);
  const why = `${news} ${comesBack}`;
  useEffect(() => {
    let current = true;
    ask().then(
      (value) => {
        if (current) setLast({ ask, why, value, problem: null });
      },
      (error: unknown) => {
        if (!current) return;
        const problem = asCallError(error);
        setLast((before) => {
          const value = before?.ask === ask ? before.value : null;
          return { ask, why, value, problem };
        });
      },
    );
    return () => {
      current = false;
    };
  }, [ask, why]);
  return last?.ask === ask ? last : { value: null, problem: null };
}

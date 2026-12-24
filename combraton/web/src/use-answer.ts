import type { CallError } from "@combraton/drawing/views";
import { useEffect, useState } from "react";

import { asCallError } from "./problems.ts";

/**
 * What a screen knows about a call with one answer. Both are `null` while it waits. When it was
 * asked again and that failed, `value` is still the answer from before.
 */
export interface Answered<Value> {
  readonly value: Value | null;
  readonly problem: CallError | null;
}

/**
 * Asks once when the screen opens, and again when `ask` is another function or there is `news`. For
 * news the old answer stays on screen until the new one is here.
 */
export function useAnswer<Value>(ask: () => Promise<Value>, news = ""): Answered<Value> {
  const [last, setLast] = useState<
    Answered<Value> & { readonly ask: () => Promise<Value>; readonly news: string }
  >();
  useEffect(() => {
    let current = true;
    ask().then(
      (value) => {
        if (current) setLast({ ask, news, value, problem: null });
      },
      (error: unknown) => {
        if (!current) return;
        const problem = asCallError(error);
        setLast((before) => {
          const value = before?.ask === ask ? before.value : null;
          return { ask, news, value, problem };
        });
      },
    );
    return () => {
      current = false;
    };
  }, [ask, news]);
  return last?.ask === ask ? last : { value: null, problem: null };
}

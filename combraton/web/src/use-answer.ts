import type { CallError } from "@combraton/drawing/views";
import { useEffect, useState } from "react";

import { asCallError } from "./problems.ts";

/** What a screen knows about a call with one answer. Both are `null` while it waits. */
export interface Answered<Value> {
  readonly value: Value | null;
  readonly problem: CallError | null;
}

/** Asks once when the screen opens, and again when `ask` is another function. */
export function useAnswer<Value>(ask: () => Promise<Value>): Answered<Value> {
  const [last, setLast] = useState<Answered<Value> & { readonly ask: () => Promise<Value> }>();
  useEffect(() => {
    let current = true;
    const keep = (answered: Answered<Value>) => {
      if (current) setLast({ ask, ...answered });
    };
    ask().then(
      (value) => keep({ value, problem: null }),
      (error: unknown) => keep({ value: null, problem: asCallError(error) }),
    );
    return () => {
      current = false;
    };
  }, [ask]);
  return last?.ask === ask ? last : { value: null, problem: null };
}

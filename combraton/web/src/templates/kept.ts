// What a person typed into a dialog or a way, kept by what it belongs to until it is used, so that
// Escape, a look elsewhere or a second try loses nothing.
import { useState } from "react";

/**
 * One kind of thing to keep. `useKept` is the state of one of them, `forget` drops those whose key
 * starts so, once they are used.
 */
export function keeping<Value>(first: Value) {
  const kept = new Map<string, Value>();
  const useKept = (key: string) => {
    const [all, setAll] = useState<ReadonlyMap<string, Value>>(kept);
    const set = (next: Value) => {
      kept.set(key, next);
      setAll(new Map(kept));
    };
    return [all.get(key) ?? first, set] as const;
  };
  const forget = (start: string) => {
    for (const key of kept.keys()) if (key.startsWith(start)) kept.delete(key);
  };
  return { useKept, forget };
}

/** What was typed or chosen on the four ways to make a template, by project. */
export const wayTexts = keeping("");

/** What the person ticked as different each time, by project and drawing. */
export const wayTicks = keeping<ReadonlySet<string>>(new Set());

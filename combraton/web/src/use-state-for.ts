import { useState } from "react";

/**
 * One state for each key, for a component that stays while the key changes. `change` belongs to the
 * key it was made for, so an answer that comes late never lands at another key. `every` has them all.
 */
export function useStateFor<Value extends object>(key: string, first: Value) {
  const [all, setAll] = useState<ReadonlyMap<string, Value>>(new Map());
  const change = (next: Partial<Value>) =>
    setAll((before) => new Map(before).set(key, { ...(before.get(key) ?? first), ...next }));
  return [all.get(key) ?? first, change, [...all.values()]] as const;
}

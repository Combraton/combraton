// What a person typed into a dialog or a way, kept by what it belongs to until it is used, so that
// Escape, a look elsewhere or a second try loses nothing.
import { useState } from "react";

import { useHost } from "../host.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";

/**
 * One kind of thing to keep. `useKept` is the state of one of them, `forget` drops those whose key
 * starts so, once they are used. What `isTyped` finds in it holds back a close where it has a `place`.
 */
export function keeping<Value>(first: Value, isTyped: (value: Value) => boolean) {
  const kept = new Map<string, Value>();
  const unsaved = new KeptUnsaved<Value>();
  const useKept = (key: string, place?: string) => {
    const [all, setAll] = useState<ReadonlyMap<string, Value>>(kept);
    const set = (next: Value) => {
      kept.set(key, next);
      if (place !== undefined && isTyped(next)) unsaved.set(key, next, place);
      else unsaved.delete(key);
      setAll(new Map(kept));
    };
    return [all.get(key) ?? first, set] as const;
  };
  const forget = (start: string) => {
    for (const key of kept.keys()) {
      if (!key.startsWith(start)) continue;
      kept.delete(key);
      unsaved.delete(key);
    }
  };
  return { useKept, forget };
}

/** What was typed or chosen on the four ways to make a template, by project. */
export const wayTexts = keeping("", (text) => text.trim() !== "");

/** What the person ticked as different each time, by project and drawing. */
export const wayTicks = keeping<ReadonlySet<string>>(new Set(), (ticks) => ticks.size > 0);

/** Where the ways to a new template stand, in the words of the screen. */
export function useNewPlace(projectId: string): string {
  const project = useHost().projectName(projectId);
  return project ? `A new template in ${project}` : "A new template";
}

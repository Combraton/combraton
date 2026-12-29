// Which files of a list are open, kept while the page is.
import { useSyncExternalStore } from "react";

/** The open files of one list, by `idOf`. */
export interface KeptOpen {
  readonly now: () => ReadonlySet<string>;
  readonly hear: (listener: () => void) => () => void;
  readonly turn: (id: string) => void;
}

/** Begins with every file closed. */
export function keptOpen(): KeptOpen {
  let now: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  return {
    now: () => now,
    hear: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    turn: (id) => {
      const others = [...now].filter((one) => one !== id);
      now = new Set(now.has(id) ? others : [...others, id]);
      for (const listener of listeners) listener();
    },
  };
}

/** The open files, up to date. */
export const useOpen = (open: KeptOpen): ReadonlySet<string> =>
  useSyncExternalStore(open.hear, open.now, open.now);

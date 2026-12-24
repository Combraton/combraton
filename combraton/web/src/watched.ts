// Keeps the newest state of something the server goes on telling us about.
import type { CallError } from "@combraton/drawing/views";

/** The newest state, and why there is no news. `problem` is `null` while updates come in. */
export interface Watched<State> {
  readonly state: State;
  readonly problem: CallError | null;
}

/** A state that React can follow with `useSyncExternalStore`. */
export interface WatchedStore<State> {
  readonly read: () => Watched<State>;
  readonly subscribe: (onChange: () => void) => () => void;
}

/**
 * Watches while somebody looks. A problem keeps the last state, because an old drawing with a
 * message helps more than an empty screen, and the next update clears it.
 */
export function watchedStore<State, Update>(
  start: State,
  apply: (state: State, update: Update) => State,
  watch: (
    onUpdate: (update: Update) => void,
    onProblem: (problem: CallError) => void,
  ) => () => void,
): WatchedStore<State> {
  let now: Watched<State> = { state: start, problem: null };
  let stop: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const change = (next: Watched<State>) => {
    now = next;
    for (const listener of listeners) listener();
  };
  return {
    read: () => now,
    subscribe: (onChange) => {
      listeners.add(onChange);
      stop ??= watch(
        (update) => change({ state: apply(now.state, update), problem: null }),
        (problem) => change({ state: now.state, problem }),
      );
      return () => {
        listeners.delete(onChange);
        if (listeners.size > 0) return;
        stop?.();
        stop = null;
      };
    },
  };
}

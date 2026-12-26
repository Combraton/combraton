import { applyWorkListUpdate, type WorkListUpdate, type WorkRow } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import { type Calls, useCalls } from "./calls.ts";
import { type Watched, type WatchedStore, watchedStore } from "./watched.ts";

/** What the rows are until the server has sent them: the same empty list each time. */
export const notHereYet: readonly WorkRow[] = [];

// One for each server. A page that opens then has the rows at once from those that look already,
// such as the sidebar, and does not say for a moment that nothing waits.
const stores = new WeakMap<Calls, WatchedStore<readonly WorkRow[]>>();

/** The rows of all work on one server, for a place that is not a component. */
export function allWorkStore(calls: Calls): WatchedStore<readonly WorkRow[]> {
  const known = stores.get(calls);
  if (known) return known;
  const store = watchedStore<readonly WorkRow[], WorkListUpdate>(
    notHereYet,
    applyWorkListUpdate,
    (onUpdate, onProblem) => calls.watchAllWork({}, onUpdate, onProblem),
  );
  stores.set(calls, store);
  return store;
}

/** The rows of all work on this server, kept up to date. */
export function useAllWork(): Watched<readonly WorkRow[]> & { readonly again: () => void } {
  const store = allWorkStore(useCalls());
  return { ...useSyncExternalStore(store.subscribe, store.read, store.read), again: store.again };
}

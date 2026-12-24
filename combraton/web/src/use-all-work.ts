import { applyWorkListUpdate, type WorkListUpdate, type WorkRow } from "@combraton/drawing/views";
import { useMemo, useSyncExternalStore } from "react";

import { type Calls, useCalls } from "./calls.ts";
import { type Watched, type WatchedStore, watchedStore } from "./watched.ts";

/** The rows of all work on one server, for a place that is not a component. */
export const allWorkStore = ({ watchAllWork }: Calls): WatchedStore<readonly WorkRow[]> =>
  watchedStore<readonly WorkRow[], WorkListUpdate>([], applyWorkListUpdate, (onUpdate, onProblem) =>
    watchAllWork({}, onUpdate, onProblem),
  );

/** The rows of all work on this server, kept up to date. */
export function useAllWork(): Watched<readonly WorkRow[]> {
  const calls = useCalls();
  const store = useMemo(() => allWorkStore(calls), [calls]);
  return useSyncExternalStore(store.subscribe, store.read, store.read);
}

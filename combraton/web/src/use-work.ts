import { applyWorkUpdate, type WorkUpdate, type WorkView } from "@combraton/drawing/views";
import { useMemo, useSyncExternalStore } from "react";

import { useCalls } from "./calls.ts";
import { type Watched, watchedStore } from "./watched.ts";

/** One piece of work, kept up to date. Its state is `null` until the server has sent it. */
export function useWork(workId: string): Watched<WorkView | null> & { readonly again: () => void } {
  const { watchWork } = useCalls();
  const store = useMemo(
    () =>
      watchedStore<WorkView | null, WorkUpdate>(null, applyWorkUpdate, (onUpdate, onProblem) =>
        watchWork({ workId }, onUpdate, onProblem),
      ),
    [watchWork, workId],
  );
  return { ...useSyncExternalStore(store.subscribe, store.read), again: store.again };
}

// Where the person is taken when a new path has started, and what they are told there.
import { useSyncExternalStore } from "react";

import type { WorkPlace } from "../host.ts";
import { Said } from "./said.tsx";

// The path starts on one page and is shown on another, so the page alone cannot hold it.
let started: { readonly runId: string; readonly number: number } | null = null;
const listeners = new Set<() => void>();
const tell = (next: typeof started) => {
  started = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = () => started;

const message = { words: "New path started. The first path is kept." };

/** Shows the drawing with both paths and nothing beside it, and says there that the new one began. */
export const showNewPath =
  (onPlace: (place: Partial<WorkPlace>) => void) =>
  (runId: string): void => {
    tell({ runId, number: (started?.number ?? 0) + 1 });
    onPlace({ page: "drawing", runId, paths: "both" });
  };

/** The message over the bar when this path has just begun. It goes by itself. */
export function NewPathSaid({ runId }: { readonly runId: string }) {
  const now = useSyncExternalStore(subscribe, read, read);
  const isThis = now?.runId === runId;
  return (
    <Said message={isThis ? message : null} number={now?.number ?? 0} onDone={() => tell(null)} />
  );
}

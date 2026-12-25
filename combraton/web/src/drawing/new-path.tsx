// Where the person is taken when a new path has started, and what they are told there.
import { useLayoutEffect, useSyncExternalStore } from "react";

import type { WorkPlace } from "../host.ts";
import { Said } from "./said.tsx";
import { cardKey } from "./two-paths.ts";

// The path starts on one page and is shown on another, so the page alone cannot hold it.
let started: {
  readonly runId: string;
  readonly number: number;
  /** The step that it goes on from, until the keyboard is at its card. */
  readonly stepId: string | null;
} | null = null;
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
  (runId: string, stepId: string): void => {
    tell({ runId, stepId, number: (started?.number ?? 0) + 1 });
    onPlace({ page: "drawing", runId, paths: "both" });
  };

// The panel or the question that had the keyboard is gone. A step that both paths share has one card.
function useKeyboardAtCard(stepId: string | null) {
  useLayoutEffect(() => {
    if (stepId === null) return;
    const cards = [cardKey("second", stepId), cardKey("both", stepId)];
    const found = cards.flatMap(
      (key) =>
        document.querySelector<HTMLElement>(`[data-step="${CSS.escape(key)}"] > button`) ?? [],
    );
    found[0]?.focus();
    if (started) tell({ ...started, stepId: null });
  }, [stepId]);
}

/** The message over the bar when this path has just begun. It goes by itself. */
export function NewPathSaid({ runId }: { readonly runId: string }) {
  const now = useSyncExternalStore(subscribe, read, read);
  const isThis = now?.runId === runId;
  useKeyboardAtCard(isThis ? now.stepId : null);
  return (
    <Said message={isThis ? message : null} number={now?.number ?? 0} onDone={() => tell(null)} />
  );
}

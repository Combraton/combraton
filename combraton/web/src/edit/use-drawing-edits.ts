import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useSyncExternalStore } from "react";

import { useHasNewGoal } from "../again/typed-goals.ts";
import { type Calls, useCalls } from "../calls.ts";
import { useSavedWork } from "../work/work-without-keys.ts";
import { type Drawing, DrawingStore } from "./drawing-store.ts";
import { takeWordsBack } from "./writing.ts";

// One store for each work of each server. It lives on when the page is left, so that what is not
// saved yet still gets saved, and undo is still there on the way back.
const stores = new WeakMap<Calls["changeWorkflow"], Map<string, DrawingStore>>();

function storeOf(
  changeWorkflow: Calls["changeWorkflow"],
  { workId, title, lastChange }: WorkView,
): DrawingStore {
  const known = stores.get(changeWorkflow) ?? new Map<string, DrawingStore>();
  stores.set(changeWorkflow, known);
  const store =
    known.get(workId) ??
    new DrawingStore(
      (basedOn, { workflow, values }) => changeWorkflow({ workId, basedOn, workflow, values }),
      lastChange,
    );
  store.place = `The drawing of ${title}`;
  known.set(workId, store);
  return store;
}

/** The drawing of a work as it is being edited, and the store that changes it. */
export function useDrawingEdits(work: WorkView) {
  const { changeWorkflow } = useCalls();
  const store = storeOf(changeWorkflow, work);
  const edits = useSyncExternalStore(store.subscribe, store.read, store.read);
  // What is saved goes back whole, also a word that the page does not show.
  const { workflow, values, version } = useSavedWork(work);
  useEffect(() => {
    if (workflow) store.see({ workflow, values }, version);
  }, [store, workflow, values, version]);
  const { mends, startedAt } = work.drawnBy ?? {};
  useEffect(() => {
    const { before, after } = mends ?? {};
    if (!before || !after || startedAt === undefined) return;
    store.didForThem(startedAt, (now) => takeWordsBack(now, { before, after }));
  }, [store, mends, startedAt]);
  const drawing: Drawing | null = edits.mine ?? (workflow ? { workflow, values } : null);
  const hasNewGoal = useHasNewGoal(work);
  // The number of the drawing that is on the screen.
  return { ...edits, hasNewGoal, version: edits.mine ? edits.version : version, drawing, store };
}

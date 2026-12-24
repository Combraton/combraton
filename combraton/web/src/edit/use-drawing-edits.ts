import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { type Drawing, DrawingStore } from "./drawing-store.ts";

// One store for each work of each server. It lives on when the page is left, so that what is not
// saved yet still gets saved, and undo is still there on the way back.
const stores = new WeakMap<Calls["changeWorkflow"], Map<string, DrawingStore>>();

function storeOf(
  changeWorkflow: Calls["changeWorkflow"],
  { workId, lastChange }: WorkView,
): DrawingStore {
  const known = stores.get(changeWorkflow) ?? new Map<string, DrawingStore>();
  stores.set(changeWorkflow, known);
  const store =
    known.get(workId) ??
    new DrawingStore(
      (basedOn, { workflow, values }) =>
        changeWorkflow({ workId, basedOn: basedOn.workflow, workflow, values }),
      lastChange,
    );
  known.set(workId, store);
  return store;
}

/** The drawing of a work as it is being edited, and the store that changes it. */
export function useDrawingEdits(work: WorkView) {
  const { changeWorkflow } = useCalls();
  const store = storeOf(changeWorkflow, work);
  const edits = useSyncExternalStore(store.subscribe, store.read, store.read);
  const { workflow, values } = work;
  useEffect(() => {
    if (workflow) store.see({ workflow, values });
  }, [store, workflow, values]);
  const drawing: Drawing | null = edits.mine ?? (workflow ? { workflow, values } : null);
  return { ...edits, drawing, store };
}

import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import type { Edge } from "../drawing/geometry.ts";
import type { Place } from "../drawing/moved.ts";
import { filled } from "../drawing/words.ts";
import { useHost } from "../host.ts";
import {
  addAgent,
  type Added,
  addWith,
  arrowBetween,
  connect,
  disconnect,
  type WithStep,
} from "./canvas-edits.ts";
import { takeAdded } from "./just-added.ts";
import { focusNeighbour } from "./step-order.tsx";
import { removeStep } from "./step-edits.ts";
import type { Drawing, DrawingStore } from "./drawing-store.ts";
import { useDrawingEdits } from "./use-drawing-edits.ts";

/** A short word to the person about something they just did, with the way back where there is one. */
export interface Message {
  readonly words: string;
  readonly undo?: { readonly says: string; readonly act: () => void };
}

/** What a person can change right on the drawing. Every change is saved and can be undone. */
export type CanvasEdits = ReturnType<typeof useCanvasEdits>;

interface Editing {
  /** `null` while it is no draft: nothing is asked of it then, and nothing written to it. */
  readonly drawing: Drawing | null;
  readonly store: DrawingStore;
  readonly openId: string | null;
  /** Opens the panel of a step, or closes it. */
  readonly onOpen: (stepId: string | null) => void;
  readonly onMessage: (message: Message) => void;
}

const nameIn = (drawing: Drawing | null) => (stepId: string) => {
  const name = drawing?.workflow.steps.find(({ id }) => id === stepId)?.name;
  return drawing && name !== undefined ? `“${filled(name, drawing.workflow, drawing.values)}”` : "";
};

// The only place where a change on the canvas is written.
const changeWith =
  ({ drawing, store }: Pick<Editing, "drawing" | "store">) =>
  (edit: (workflow: Workflow) => Workflow, say?: string): void => {
    if (!drawing) return;
    store.change((now) => ({ ...now, workflow: edit(now.workflow) }), say ? { say } : {});
  };

function arrowEdits({ drawing, store, onMessage }: Editing) {
  const nameOf = nameIn(drawing);
  const change = changeWith({ drawing, store });
  return {
    connect: (edge: Edge) => {
      if (!drawing || edge.from === edge.to) return;
      const [from, to] = [nameOf(edge.from), nameOf(edge.to)];
      const kind = arrowBetween(drawing.workflow, edge);
      if (kind === "new") change((now) => connect(now, edge), `${to} now waits for ${from}.`);
      else if (kind === "there") onMessage({ words: `${to} waits for ${from} already.` });
      else if (kind === "circle") {
        onMessage({ words: "That would go in a circle. Use a review loop, which has a limit." });
      }
    },
    disconnect: (edge: Edge) =>
      change(
        (now) => disconnect(now, edge),
        `${nameOf(edge.to)} no longer waits for ${nameOf(edge.from)}.`,
      ),
  };
}

// Takes a step out as its panel does.
const removing =
  ({ drawing, store, openId, onOpen, onMessage }: Editing) =>
  (stepId: string) => {
    const step = drawing?.workflow.steps.find(({ id }) => id === stepId);
    if (!drawing || !step) return;
    if (drawing.workflow.steps.length === 1) {
      onMessage({ words: "A drawing needs at least one step." });
      return;
    }
    focusNeighbour(step, drawing);
    changeWith({ drawing, store })((now) => removeStep(now, stepId));
    if (openId === stepId) onOpen(null);
  };

// The panel of a step that was just added opens with the keyboard in its name.
function useNameOfAdded(workId: string, openId: string | null) {
  const added = useRef<string | null>(null);
  useEffect(() => {
    if (openId === null) return;
    const isNew = takeAdded(workId, openId) || added.current === openId;
    if (!isNew) return;
    added.current = null;
    const name = document.querySelector<HTMLInputElement>(
      `[data-step-name="${CSS.escape(openId)}"]`,
    );
    // Chosen, so that the first letter takes the place of "New step".
    name?.focus();
    name?.select();
  }, [workId, openId]);
  return (stepId: string) => {
    added.current = stepId;
  };
}

/** The changes a person makes right on the drawing. */
export function useCanvasEdits({
  work,
  canChange,
  ...asked
}: Omit<Editing, "drawing" | "store"> & {
  readonly work: WorkView;
  /** It is a draft that this person may change. */
  readonly canChange: boolean;
}) {
  const { openId, onOpen, onMessage } = asked;
  const { store, drawing: now } = useDrawingEdits(work);
  const drawing = canChange ? now : null;
  const ready = useHost().agents.map(({ agent }) => agent);
  const writeNameOf = useNameOfAdded(work.workId, openId);
  const add = (made: WithStep | { readonly refused: string }): WithStep | null => {
    if ("refused" in made) {
      onMessage({ words: made.refused });
      return null;
    }
    changeWith({ drawing, store })(() => made.workflow);
    writeNameOf(made.stepId);
    onOpen(made.stepId);
    return made;
  };
  const editing = { ...asked, drawing, store };
  return {
    /**
     * The drawing with every change, also one that the server has not heard of yet. `null` while it
     * cannot be changed.
     */
    workflow: drawing?.workflow ?? null,
    nameOf: nameIn(drawing),
    onMessage,
    /** Adds what a button stands for, after the chosen step or in the place that suits it. */
    add: (kind: Added, chosen: string | null) =>
      drawing && add(addWith(drawing.workflow, kind, chosen, ready)),
    /**
     * Adds an agent that waits for `from`, or for nothing. Whoever makes a new drawing for it also
     * needs to know the `place` of its card, for text of the usual size.
     */
    addAgent: (from: string | null, _place: Place) =>
      drawing && add(addAgent(drawing.workflow, from, ready)),
    remove: removing(editing),
    ...arrowEdits(editing),
  };
}

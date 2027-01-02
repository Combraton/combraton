import type { Workflow } from "@combraton/drawing";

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
import { tellAdded } from "./just-added.ts";
import { focusNeighbour } from "./step-order.tsx";
import { addStepAfter, removeStep, type StepKind } from "./step-edits.ts";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";

/** A short word to the person about something they just did, with the way back where there is one. */
export interface Message {
  readonly words: string;
  readonly undo?: { readonly says: string; readonly act: () => void };
}

/** What a person can change right on the drawing. Every change is saved and can be undone. */
export type CanvasEdits = ReturnType<typeof useCanvasEdits>;

interface Editing {
  /** The work it is the drawing of. A template has none. */
  readonly workId?: string;
  /** `null` while it is no draft: nothing is asked of it then, and nothing written to it. */
  readonly drawing: Drawing | null;
  /** The drawing on the screen, for the names of its cards where it is no draft: they can be moved. */
  readonly shown?: Drawing;
  readonly store: Changes;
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

/** The changes a person makes right on the drawing. */
export function useCanvasEdits(editing: Editing) {
  const { workId = null, drawing, store, onOpen, onMessage } = editing;
  const ready = useHost().agents.map(({ agent }) => agent);
  const add = (made: WithStep | { readonly refused: string }): WithStep | null => {
    if ("refused" in made) {
      onMessage({ words: made.refused });
      return null;
    }
    changeWith({ drawing, store })(() => made.workflow);
    tellAdded(workId, made.stepId);
    onOpen(made.stepId);
    return made;
  };
  return {
    /**
     * The drawing with every change, also one that the server has not heard of yet. `null` while it
     * cannot be changed.
     */
    workflow: drawing?.workflow ?? null,
    nameOf: nameIn(drawing ?? editing.shown ?? null),
    onMessage,
    /** Adds what a button stands for, after the chosen step or in the place that suits it. */
    add: (kind: Added, chosen: string | null) =>
      drawing && add(addWith(drawing.workflow, kind, chosen, ready)),
    /** Puts a step of this kind right after another one, as the plus below the open card does. */
    addAfter: (stepId: string, kind: StepKind): WithStep | null => {
      const made = drawing && addStepAfter(drawing.workflow, stepId, kind, ready);
      return made?.stepId ? add({ workflow: made.workflow, stepId: made.stepId }) : null;
    },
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

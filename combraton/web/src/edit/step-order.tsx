import { type Step, stepsAfter } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { fieldName } from "../parts/field.tsx";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";
import { LoopFields } from "./loop-fields.tsx";
import {
  addStepAfter,
  changeStep,
  moveEarlier,
  moveLater,
  removeStep,
  type StepKind,
} from "./step-edits.ts";

const kinds: readonly (readonly [StepKind, string])[] = [
  ["review", "A review"],
  ["agent", "An agent"],
  ["check", "A command"],
  ["question", "A question to you"],
];

interface OrderProps {
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: Changes;
}

function ComesAfter({ step, drawing, store }: OrderProps) {
  const { workflow, values } = drawing;
  const later = stepsAfter(workflow, step.id);
  const others = workflow.steps.filter(({ id }) => id !== step.id && !later.has(id));
  const toggle = (id: string) =>
    store.change((now) => ({
      ...now,
      workflow: changeStep(now.workflow, step.id, (old) => ({
        ...old,
        after: old.after.includes(id) ? old.after.filter((one) => one !== id) : [...old.after, id],
      })),
    }));
  return (
    <fieldset className="flex flex-col gap-1 text-sm">
      <legend className={`mb-1.5 ${fieldName}`}>Starts after</legend>
      {others.length === 0 ? <p className="text-muted-foreground">It is the first step.</p> : null}
      {others.map((other) => (
        <label key={other.id} className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-primary"
            checked={step.after.includes(other.id)}
            onChange={() => toggle(other.id)}
          />
          <span className="wrap-anywhere">{filled(other.name, workflow, values)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function AddAfter({ onAdd }: { readonly onAdd: (kind: StepKind) => void }) {
  return (
    <div role="group" aria-label="Add a step after this one" className="flex flex-col gap-1.5">
      <p className={fieldName}>Add a step after this one</p>
      <div className="flex flex-wrap gap-2">
        {kinds.map(([kind, words]) => (
          <Button
            key={kind}
            size="small"
            // The second click of a double click is no second step.
            onClick={(event) => event.detail < 2 && onAdd(kind)}
          >
            {words}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Move({ step, drawing, store }: OrderProps) {
  const move = (how: typeof moveEarlier) =>
    store.change((now) => ({ ...now, workflow: how(now.workflow, step.id) ?? now.workflow }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="small"
        disabled={moveEarlier(drawing.workflow, step.id) === null}
        onClick={() => move(moveEarlier)}
      >
        Move earlier
      </Button>
      <Button
        size="small"
        disabled={moveLater(drawing.workflow, step.id) === null}
        onClick={() => move(moveLater)}
      >
        Move later
      </Button>
    </div>
  );
}

/** Gives the keyboard to the card next to a step that goes, so that it has somewhere to be. */
export function focusNeighbour(step: Step, { workflow }: Drawing) {
  const next = step.after[0] ?? workflow.steps.find(({ after }) => after.includes(step.id))?.id;
  if (!next) return;
  document.querySelector<HTMLElement>(`[data-step="${CSS.escape(next)}"] button`)?.focus();
}

/** Where the step stands: what it starts after, its loop, a next step, and taking it out. */
export function StepOrder({
  step,
  drawing,
  store,
  onAdded,
  onRemoved,
}: OrderProps & {
  /** A step was added after this one. */
  readonly onAdded: (stepId: string) => void;
  readonly onRemoved: () => void;
}) {
  const ready = useHost().agents.map(({ agent }) => agent);
  const add = (kind: StepKind) => {
    const { stepId } = addStepAfter(drawing.workflow, step.id, kind, ready);
    store.change((now) => ({
      ...now,
      workflow: addStepAfter(now.workflow, step.id, kind, ready).workflow,
    }));
    if (stepId !== null) onAdded(stepId);
  };
  const remove = () => {
    focusNeighbour(step, drawing);
    store.change((now) => ({ ...now, workflow: removeStep(now.workflow, step.id) }));
    onRemoved();
  };
  return (
    <div className="flex flex-col gap-4">
      <LoopFields step={step} drawing={drawing} store={store} />
      <ComesAfter step={step} drawing={drawing} store={store} />
      <Move step={step} drawing={drawing} store={store} />
      <AddAfter onAdd={add} />
      <div>
        <Button
          size="small"
          look="danger"
          disabled={drawing.workflow.steps.length === 1}
          onClick={remove}
        >
          Remove step
        </Button>
      </div>
    </div>
  );
}

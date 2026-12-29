// Where a step stands in the drawing: what it starts after, what comes next, and the menu that moves it.
import { type Step, stepsAfter } from "@combraton/drawing";
import { EllipsisIcon } from "lucide-react";

import { filled } from "../drawing/words.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ClosedLine, PlainLine } from "../parts/closed-line.tsx";
import { fieldName } from "../parts/field.tsx";
import { Menu } from "../parts/menu.tsx";
import type { Drawing } from "./drawing-store.ts";
import {
  addStepAfter,
  changeStep,
  moveEarlier,
  moveLater,
  removeStep,
  type StepKind,
} from "./step-edits.ts";
import type { Changes } from "./store-state.ts";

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

const namesOf = ({ workflow, values }: Drawing, are: (step: Step) => boolean) =>
  workflow.steps.filter(are).map(({ name }) => filled(name, workflow, values));

/** The line with the steps that this one starts after. */
export function AfterLine({
  step,
  drawing,
  store,
  isWrong,
}: OrderProps & { readonly isWrong: boolean }) {
  const { workflow, values } = drawing;
  const later = stepsAfter(workflow, step.id);
  const others = workflow.steps.filter(({ id }) => id !== step.id && !later.has(id));
  const names = namesOf(drawing, ({ id }) => step.after.includes(id));
  const toggle = (id: string) =>
    store.change((now) => ({
      ...now,
      workflow: changeStep(now.workflow, step.id, (old) => ({
        ...old,
        after: old.after.includes(id) ? old.after.filter((one) => one !== id) : [...old.after, id],
      })),
    }));
  if (others.length === 0 && !isWrong) {
    return <PlainLine label="Starts after" says="Nothing, it is the first step" />;
  }
  return (
    <ClosedLine
      label="Starts after"
      says={names.length === 0 ? "Nothing, it starts at once" : names.join(", ")}
      mustOpen={isWrong}
    >
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="sr-only">Starts after</legend>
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
    </ClosedLine>
  );
}

/** The line with the steps that wait for this one. */
export function NextLine({ step, drawing }: Pick<OrderProps, "step" | "drawing">) {
  const names = namesOf(drawing, ({ after }) => after.includes(step.id));
  return (
    <PlainLine
      label="Goes on to"
      says={names.length === 0 ? "Nothing, it is the last step" : names.join(", ")}
    />
  );
}

/** The kinds of step to add after this one. */
export function AddAfter({
  step,
  drawing,
  store,
  onAdded,
}: OrderProps & { readonly onAdded: (stepId: string) => void }) {
  const ready = useHost().agents.map(({ agent }) => agent);
  const add = (kind: StepKind) => {
    const { stepId } = addStepAfter(drawing.workflow, step.id, kind, ready);
    store.change((now) => ({
      ...now,
      workflow: addStepAfter(now.workflow, step.id, kind, ready).workflow,
    }));
    if (stepId !== null) onAdded(stepId);
  };
  return (
    <div role="group" aria-label="Add a step after this one" className="flex flex-col gap-1.5">
      <p className={fieldName}>Add a step after this one</p>
      <div className="flex flex-wrap gap-2">
        {kinds.map(([kind, words]) => (
          <Button
            key={kind}
            size="small"
            // The second click of a double click is no second step.
            onClick={(event) => event.detail < 2 && add(kind)}
          >
            {words}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Gives the keyboard to the card next to a step that goes, so that it has somewhere to be. */
export function focusNeighbour(step: Step, { workflow }: Drawing) {
  const next = step.after[0] ?? workflow.steps.find(({ after }) => after.includes(step.id))?.id;
  if (!next) return;
  document.querySelector<HTMLElement>(`[data-step="${CSS.escape(next)}"] button`)?.focus();
}

/** What is seldom done with a step: another name, another place, or taking it out. */
export function StepMenu({
  step,
  drawing,
  store,
  onRename,
  onRemoved,
}: OrderProps & { readonly onRename: () => void; readonly onRemoved: () => void }) {
  const move = (how: typeof moveEarlier) => ({
    isOff: how(drawing.workflow, step.id) === null,
    onPick: () =>
      store.change((now) => ({ ...now, workflow: how(now.workflow, step.id) ?? now.workflow })),
  });
  const remove = () => {
    focusNeighbour(step, drawing);
    store.change((now) => ({ ...now, workflow: removeStep(now.workflow, step.id) }));
    onRemoved();
  };
  return (
    <Menu
      label="More for this step"
      sign={<EllipsisIcon aria-hidden />}
      className="size-8.5!"
      entries={[
        { says: "Rename", onPick: onRename },
        { says: "Move earlier", ...move(moveEarlier) },
        { says: "Move later", ...move(moveLater) },
        {
          says: "Remove step",
          onPick: remove,
          isOff: drawing.workflow.steps.length === 1,
          isDanger: true,
        },
      ]}
    />
  );
}

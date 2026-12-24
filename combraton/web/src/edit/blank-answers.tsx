import type { Workflow } from "@combraton/drawing";

import { CommandList } from "../parts/command-list.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing, DrawingStore } from "./drawing-store.ts";
import { usesBlank } from "./step-edits.ts";

const commandHasBlank = (workflow: Workflow) =>
  workflow.steps.some((step) => step.kind === "check" && step.command.includes("{{"));

const blanksOf = ({ blanks, steps }: Workflow, stepId: string) => {
  const step = steps.find(({ id }) => id === stepId);
  return step ? blanks.filter(({ id }) => usesBlank(step, id)) : [];
};

/**
 * The person's answers for the blanks, with every command they end up in, whole. With `stepId` it is
 * only those of that step.
 */
export function BlankAnswers({
  drawing,
  store,
  stepId,
}: {
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  readonly stepId?: string;
}) {
  const { workflow, values } = drawing;
  const blanks = stepId === undefined ? workflow.blanks : blanksOf(workflow, stepId);
  if (blanks.length === 0) return null;
  const answer = (id: string, text: string) =>
    store.change((now) => ({ ...now, values: { ...now.values, [id]: text } }), {
      key: `answer ${id}`,
    });
  return (
    <fieldset className="flex flex-col gap-2 border-t pt-2.5">
      <legend className="sr-only">Your answers</legend>
      {blanks.map((blank) => (
        <Field key={blank.id} label={blank.ask}>
          <input
            value={values[blank.id] ?? ""}
            data-needs-answer={values[blank.id]?.trim() ? undefined : ""}
            placeholder={`For example: ${blank.example}`}
            onChange={(event) => answer(blank.id, event.target.value)}
            className={fieldLook}
          />
        </Field>
      ))}
      {stepId === undefined && commandHasBlank(workflow) ? (
        <CommandList workflow={workflow} values={values} />
      ) : null}
    </fieldset>
  );
}

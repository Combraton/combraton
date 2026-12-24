import { fillText, type Workflow } from "@combraton/drawing";

import { CommandList } from "../parts/command-list.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing, DrawingStore } from "./drawing-store.ts";

const usesBlank = (workflow: Workflow) =>
  workflow.steps.some((step) => step.kind === "check" && step.command.includes("{{"));

/** The blanks that one step uses, in any of its texts. */
const blanksOf = (workflow: Workflow, stepId: string) => {
  const written = JSON.stringify(workflow.steps.find(({ id }) => id === stepId) ?? "");
  // A blank is used where filling it in changes the text.
  return workflow.blanks.filter(({ id }) => fillText(written, { [id]: "used" }) !== written);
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
      typed: text,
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
      {stepId === undefined && usesBlank(workflow) ? (
        <CommandList workflow={workflow} values={values} />
      ) : null}
    </fieldset>
  );
}

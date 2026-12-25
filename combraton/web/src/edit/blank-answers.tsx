import type { Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { Button } from "../parts/button.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";
import { usesBlank } from "./step-edits.ts";

const blanksOf = ({ blanks, steps }: Workflow, stepId: string) => {
  const step = steps.find(({ id }) => id === stepId);
  return step ? blanks.filter(({ id }) => usesBlank(step, id)) : [];
};

// Which step waits for the answer, for somebody who wants to see what it is for.
function StillMissing({
  drawing: { workflow, values },
  blankId,
  onOpen,
}: {
  readonly drawing: Drawing;
  readonly blankId: string;
  readonly onOpen: (stepId: string) => void;
}) {
  const step = workflow.steps.find((one) => usesBlank(one, blankId));
  return (
    <p className="flex min-h-8 items-center gap-2 text-muted-foreground">
      This still needs your answer.
      {step ? (
        <Button
          size="small"
          aria-label={`Open the step ${filled(step.name, workflow, values)}`}
          onClick={() => onOpen(step.id)}
        >
          Open the step
        </Button>
      ) : null}
    </p>
  );
}

/** The person's answers for the blanks. With `stepId` it is only those of that step. */
export function BlankAnswers({
  drawing,
  store,
  stepId,
  onOpen,
}: {
  readonly drawing: Drawing;
  readonly store: Changes;
  readonly stepId?: string;
  /** Over the drawing: goes to the step that an answer is still missing for. */
  readonly onOpen?: (stepId: string) => void;
}) {
  const { workflow, values } = drawing;
  const blanks = stepId === undefined ? workflow.blanks : blanksOf(workflow, stepId);
  if (blanks.length === 0) return null;
  const answer = (id: string, text: string) =>
    store.change((now) => ({ ...now, values: { ...now.values, [id]: text } }), {
      key: `answer ${id}`,
    });
  return (
    <fieldset className={`flex flex-col gap-2 ${onOpen ? "py-2" : "border-t pt-2.5"}`}>
      <legend className="sr-only">Your answers</legend>
      {blanks.map((blank) => {
        const missing = !values[blank.id]?.trim();
        return (
          <div key={blank.id} className="flex flex-wrap items-end gap-x-2 gap-y-1">
            <div className="min-w-0 flex-1 basis-60">
              <Field label={blank.ask}>
                <input
                  value={values[blank.id] ?? ""}
                  data-needs-answer={missing ? "" : undefined}
                  placeholder={`For example: ${blank.example}`}
                  onChange={(event) => answer(blank.id, event.target.value)}
                  className={fieldLook}
                />
              </Field>
            </div>
            {missing && onOpen ? (
              <StillMissing drawing={drawing} blankId={blank.id} onOpen={onOpen} />
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}

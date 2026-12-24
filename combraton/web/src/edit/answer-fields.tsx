import type { Answer, QuestionStep } from "@combraton/drawing";
import { XIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { DrawingStore } from "./drawing-store.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

type Answers = (
  field: string,
  typed: string,
  next: (now: readonly Answer[]) => readonly Answer[],
) => void;

// One button under the question: what it says, and whether the work goes on after it.
function AnswerRow({
  answer,
  index,
  answers,
}: {
  readonly answer: Answer;
  readonly index: number;
  readonly answers: Answers;
}) {
  const change = (field: string, typed: string, to: Partial<Answer>) =>
    answers(`${field} ${index}`, typed, (now) =>
      now.map((other, at) => (at === index ? { ...other, ...to } : other)),
    );
  return (
    <div className="flex items-center gap-2">
      <input
        aria-label={`Answer ${index + 1}`}
        value={answer.say}
        onChange={(event) => change("say", event.target.value, { say: event.target.value })}
        className={fieldLook}
      />
      <select
        aria-label={`After answer ${index + 1}`}
        value={answer.then}
        onChange={(event) => {
          const then = event.target.value === "end" ? "end" : "continue";
          change(`then ${then}`, "", { then });
        }}
        className={`${fieldLook} w-auto`}
      >
        <option value="continue">Work goes on</option>
        <option value="end">Work ends</option>
      </select>
      <Button
        look="quiet"
        size="icon"
        aria-label={`Remove answer ${index + 1}`}
        onClick={() => answers(`remove ${index}`, "", (now) => now.filter((_, at) => at !== index))}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}

/** A question to the person, and the buttons under it. */
export function AnswerFields({
  step,
  store,
}: {
  readonly step: QuestionStep;
  readonly store: DrawingStore;
}) {
  const type = useTextOfStep(store, step.id);
  const answers: Answers = (field, typed, next) =>
    type(field, typed, (now) =>
      now.kind === "question" ? { ...now, answers: next(now.answers) } : now,
    );
  const add = () =>
    answers(`add ${step.answers.length}`, "", (now) => [...now, { say: "", then: "continue" }]);
  return (
    <>
      <Field label="What you are asked">
        <textarea
          rows={3}
          value={step.question}
          onChange={(event) => {
            const question = event.target.value;
            type("question", question, (now) =>
              now.kind === "question" ? { ...now, question } : now,
            );
          }}
          className={`${fieldLook} field-sizing-content max-h-48`}
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Answers you can give</legend>
        {step.answers.map((answer, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- An answer has no id, its place names it.
          <AnswerRow key={index} answer={answer} index={index} answers={answers} />
        ))}
        <div>
          <Button size="small" onClick={add}>
            Add an answer
          </Button>
        </div>
      </fieldset>
    </>
  );
}

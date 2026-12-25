import type { Answer, QuestionStep } from "@combraton/drawing";
import { XIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import { Field, fieldLook, fieldName } from "../parts/field.tsx";
import type { DrawingStore } from "./drawing-store.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

type Answers = (field: string, next: (now: readonly Answer[]) => readonly Answer[]) => void;

// One button under the question: what it says, and whether the work goes on after it.
function AnswerRow({
  answer,
  givesUp,
  index,
  answers,
}: {
  readonly answer: Answer;
  /** Whether "end" stops the work here. Where no answer goes on, each one lets it go to its end. */
  readonly givesUp: boolean;
  readonly index: number;
  readonly answers: Answers;
}) {
  const change = (field: string, to: Partial<Answer>) =>
    answers(`${field} ${index}`, (now) =>
      now.map((other, at) => (at === index ? { ...other, ...to } : other)),
    );
  return (
    <div className="flex items-center gap-2">
      <input
        aria-label={`Answer ${index + 1}`}
        value={answer.say}
        onChange={(event) => change("say", { say: event.target.value })}
        className={fieldLook}
      />
      <select
        aria-label={`After answer ${index + 1}`}
        value={answer.then}
        onChange={(event) => {
          const then = event.target.value === "end" ? "end" : "continue";
          change(`then ${then}`, { then });
        }}
        className={`${fieldLook} w-auto`}
      >
        <option value="continue">Work goes on</option>
        <option value="end">{givesUp ? "Work ends" : "Work goes to its end"}</option>
      </select>
      <Button
        look="quiet"
        size="icon"
        aria-label={`Remove answer ${index + 1}`}
        onClick={() => answers(`remove ${index}`, (now) => now.filter((_, at) => at !== index))}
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
  const answers: Answers = (field, next) =>
    type(field, (now) => (now.kind === "question" ? { ...now, answers: next(now.answers) } : now));
  const add = () =>
    answers(`add ${step.answers.length}`, (now) => [...now, { say: "", then: "continue" }]);
  const givesUp = step.answers.some(({ then }) => then === "continue");
  return (
    <>
      <Field label="What you are asked">
        <textarea
          rows={3}
          value={step.question}
          onChange={(event) => {
            const question = event.target.value;
            type("question", (now) => (now.kind === "question" ? { ...now, question } : now));
          }}
          className={`${fieldLook} field-sizing-content max-h-48`}
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className={`mb-1.5 ${fieldName}`}>Answers you can give</legend>
        {step.answers.map((answer, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- An answer has no id, its place names it.
          <AnswerRow key={index} {...{ answer, index, answers }} givesUp={givesUp} />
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

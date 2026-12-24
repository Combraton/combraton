import { type Step, type Workflow, givesUp } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { whoDoes } from "../parts/who-does.ts";

// Everything a step says, with nothing cut.
function Said({ step, fill }: { readonly step: Step; readonly fill: (text: string) => string }) {
  if (step.kind === "check") {
    return <CommandBox>{fill(step.command)}</CommandBox>;
  }
  if (step.kind === "question") {
    const answers = step.answers.map((answer) => {
      if (givesUp(step.answers, answer)) return `${fill(answer.say)} (the work ends)`;
      // Where no answer goes on, there is nothing to tell them apart by.
      return `${fill(answer.say)}${answer.then === "end" ? "" : " (the work goes on)"}`;
    });
    return (
      <>
        <p className="whitespace-pre-wrap">{fill(step.question)}</p>
        <p className="text-muted-foreground">You can answer: {answers.join(", ")}</p>
      </>
    );
  }
  return <p className="whitespace-pre-wrap">{fill(step.brief)}</p>;
}

/** Every step of a drawing in its order, in full: what a person reads before they trust it. */
export function StepsInFull({
  workflow,
  values,
}: {
  readonly workflow: Workflow;
  readonly values: Readonly<Record<string, string>>;
}) {
  const fill = (text: string) => filled(text, workflow, values);
  const nameOf = (id: string) => fill(workflow.steps.find((step) => step.id === id)?.name ?? id);
  return (
    <ol aria-label="Its steps" className="flex list-decimal flex-col gap-3 ps-5 text-sm">
      {workflow.steps.map((step) => {
        const loop = workflow.loops.find(({ from }) => from === step.id);
        return (
          <li key={step.id} className="wrap-anywhere">
            <div className="flex flex-col gap-1">
              <p>
                <span className="font-semibold">{fill(step.name)}</span>{" "}
                <span className="text-xs text-muted-foreground">({whoDoes(step)})</span>
              </p>
              <Said step={step} fill={fill} />
              {loop ? (
                <p className="text-muted-foreground">
                  Goes back to "{nameOf(loop.backTo)}" if{" "}
                  {step.kind === "check" ? "the command fails" : "it finds problems"}. Up to{" "}
                  {loop.max + 1} rounds.
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

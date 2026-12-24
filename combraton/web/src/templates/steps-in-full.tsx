import type { Step, Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { agentNames } from "../parts/agent-mark.tsx";

const whoDoes = (step: Step) =>
  step.kind === "check" ? "a command" : step.kind === "question" ? "you" : agentNames[step.agent];

// Everything a step says, with nothing cut.
function Said({ step, fill }: { readonly step: Step; readonly fill: (text: string) => string }) {
  if (step.kind === "check") {
    return (
      <code className="rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs break-all whitespace-pre-wrap">
        {fill(step.command)}
      </code>
    );
  }
  if (step.kind === "question") {
    const answers = step.answers.map(
      ({ say, then }) => `${fill(say)} (${then === "end" ? "the work ends" : "the work goes on"})`,
    );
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
                  Goes back to "{nameOf(loop.backTo)}" if it finds problems, at most {loop.max}{" "}
                  {loop.max === 1 ? "time" : "times"}.
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

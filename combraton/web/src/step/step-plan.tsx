import type { Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { agentNames } from "../parts/agent-mark.tsx";
import { answersSentence, filled } from "../drawing/words.ts";

/** A short heading and what stands under it, in the panel of a step. */
export function Part({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

const textLook = "text-sm leading-5 whitespace-pre-wrap";

/** What is written in the drawing for one step: what it will do, run or ask. */
export function StepPlan({
  step,
  workflow,
  values,
}: {
  readonly step: Step;
  readonly workflow: Workflow;
  readonly values: WorkView["values"];
}) {
  const fill = (text: string) => filled(text, workflow, values);
  if (step.kind === "check") {
    return (
      <Part title="The command that proves it">
        <code className="rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs">
          {fill(step.command)}
        </code>
      </Part>
    );
  }
  if (step.kind === "question") {
    return (
      <Part title="What you are asked">
        <p className={textLook}>{fill(step.question)}</p>
        <p className="text-xs text-muted-foreground">{answersSentence(step.answers)}</p>
      </Part>
    );
  }
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {agentNames[step.agent]}
        {step.model ? `, ${step.model}` : ""}.{" "}
        {step.files === "reads" ? "It only reads files." : "It may change files."}
      </p>
      <Part title={step.kind === "review" ? "What it judges" : "What it is asked to do"}>
        <p className={textLook}>{fill(step.brief)}</p>
      </Part>
    </>
  );
}

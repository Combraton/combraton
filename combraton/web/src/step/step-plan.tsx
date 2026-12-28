import type { AgentStep, ReviewStep, Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { agentNames } from "../parts/agent-mark.tsx";
import { CommandBox } from "../parts/command-box.tsx";
import { useModelName } from "../parts/model-name.ts";
import { commandSentence } from "../drawing/cards.ts";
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
      <h3 className="text-xs font-bold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

const textLook = "text-sm leading-5 whitespace-pre-wrap";

function WhoDoes({ step }: { readonly step: AgentStep | ReviewStep }) {
  const nameOf = useModelName();
  return (
    <p className="text-xs text-muted-foreground">
      {agentNames[step.agent]}
      {step.model ? `, ${nameOf(step.agent, step.model)}` : ""}.{" "}
      {step.files === "reads" ? "It only reads files." : "It may change files."}
    </p>
  );
}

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
    const command = fill(step.command);
    return (
      <Part title="Command that must pass">
        {command.trim() === "" ? (
          <p className={textLook}>{commandSentence(command)}.</p>
        ) : (
          <CommandBox>{command}</CommandBox>
        )}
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
      <WhoDoes step={step} />
      <Part title="What it is told">
        <p className={textLook}>{fill(step.brief)}</p>
      </Part>
    </>
  );
}

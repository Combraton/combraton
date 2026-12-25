// What a new path keeps, what it does again, and what that cost the last time.
import {
  type AgentStep,
  costLine,
  type ReviewStep,
  showSentence,
  type Step,
} from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

/** Whether an agent does this step, so that it costs something and reads a note. */
export const isAgents = (step: Step): step is AgentStep | ReviewStep =>
  step.kind === "agent" || step.kind === "review";

/** What the steps that run again cost in this run, as one sentence. */
export function costAgain(run: RunView, again: readonly Step[]): string {
  const ran = again.filter(isAgents).flatMap(({ id, agent }) => {
    const view = run.steps.find(({ stepId }) => stepId === id);
    return view === undefined || view.round === 0 ? [] : [{ agent, cost: view.cost }];
  });
  if (ran.length === 0) return "No agent has done these steps yet, so nobody knows their cost.";
  const known = ran.flatMap(({ cost }) => (cost === null ? [] : [cost]));
  if (known.length === 0) return "No agent reported what these steps cost the last time.";
  const cost = known.reduce((sum, one) => sum + one, 0);
  const costMissingFor = [...new Set(ran.flatMap((one) => (one.cost === null ? [one.agent] : [])))];
  return `The last time these steps cost: ${costLine({ cost, costMissingFor })}`;
}

// The marks of the design: a ring for what rests, a full dot for what will be at work.
const marks = {
  kept: "border-line-loud",
  again: "border-info bg-info",
};

function StepList({
  title,
  mark,
  steps,
  run,
  children,
}: {
  readonly title: string;
  readonly mark: keyof typeof marks;
  readonly steps: readonly Step[];
  readonly run: RunView;
  readonly children?: ReactNode;
}) {
  const saidOf = ({ kind, id }: Step) => {
    if (kind !== "question") return "";
    if (mark === "again") return "You are asked again.";
    return run.steps.find(({ stepId }) => stepId === id)?.line ?? "";
  };
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-[1_1_12rem] flex-col gap-2 rounded-lg border px-3 py-2.5 text-sm"
    >
      <h3 className="text-[0.8125rem] font-bold">{title}</h3>
      <ul className="flex flex-col gap-0.5">
        {steps.map((step) => {
          const said = saidOf(step);
          return (
            <li key={step.id} className="flex items-baseline gap-2">
              <span
                aria-hidden
                className={`size-2 shrink-0 rounded-full border-2 ${marks[mark]}`}
              />
              <span className="min-w-0 wrap-anywhere">
                {showSentence(step.name)}
                {said === "" ? null : (
                  <span className="text-muted-foreground"> {showSentence(said)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}

/** The two lists side by side, one below the other in a narrow window, with the cost of the second. */
export function KeptAndAgain({
  run,
  kept,
  again,
}: {
  readonly run: RunView;
  readonly kept: readonly Step[];
  readonly again: readonly Step[];
}) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <StepList title="Kept as it is" mark="kept" steps={kept} run={run} />
      <StepList title="Runs again" mark="again" steps={again} run={run}>
        <p className="text-xs text-muted-foreground">{costAgain(run, again)}</p>
      </StepList>
    </div>
  );
}

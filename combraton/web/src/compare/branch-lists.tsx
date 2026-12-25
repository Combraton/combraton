// What a new path keeps, what it does again, and what that cost the last time.
import {
  type AgentStep,
  costLine,
  type ReviewStep,
  showSentence,
  type Step,
} from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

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

function StepList({
  title,
  steps,
  run,
  isAgain = false,
}: {
  readonly title: string;
  readonly steps: readonly Step[];
  readonly run: RunView;
  readonly isAgain?: boolean;
}) {
  // An answer that is kept is not asked again, so it stands here.
  const answerOf = ({ kind, id }: Step) =>
    kind === "question" ? run.steps.find(({ stepId }) => stepId === id)?.line : undefined;
  return (
    <section aria-label={title} className="min-w-0 flex-[1_1_12rem]">
      <h3 className="text-[0.8125rem] font-bold">{title}</h3>
      <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4.5">
        {steps.map((step) => {
          const said =
            isAgain && step.kind === "question" ? "You are asked again." : answerOf(step);
          return (
            <li key={step.id} className="wrap-anywhere">
              {showSentence(step.name)}
              {said ? <span className="text-muted-foreground"> {showSentence(said)}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The two lists side by side, one below the other in a narrow window, and the cost below them. */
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
    <div className="flex flex-col gap-2.5 rounded-lg border bg-background px-3 py-2.5 text-sm">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <StepList title="Kept as it is" steps={kept} run={run} />
        <StepList title="Runs again" steps={again} run={run} isAgain />
      </div>
      <p className="text-muted-foreground">{costAgain(run, again)}</p>
    </div>
  );
}

// What a new path keeps, what it does again, and what that cost the last time.
import {
  type AgentStep,
  costLine,
  isWriter,
  listed,
  quoted,
  type ReviewStep,
  showSentence,
  type Step,
  stepsAfter,
  type Workflow,
} from "@combraton/drawing";
import type { BranchPlace, RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

/** Whether an agent does this step, so that it costs something and reads a note. */
export const isAgents = (step: Step): step is AgentStep | ReviewStep =>
  step.kind === "agent" || step.kind === "review";

/**
 * The place that is chosen at first: the last one where this run has built nothing yet, so that all of
 * it is done another way. What a chat did before the run was not built in it.
 */
export function firstChoice(places: readonly BranchPlace[], { steps, workflow }: RunView) {
  const taken = new Set(steps.flatMap(({ stepId, reused }) => (reused ? [stepId] : [])));
  const built = workflow.steps.filter((step) => isWriter(step) && !taken.has(step.id));
  return places.findLast(({ kept }) => !built.some(({ id }) => kept.includes(id))) ?? places[0];
}

/** What the steps that run again cost in this run, as one sentence. */
export function costAgain(run: RunView, again: readonly Step[]): string {
  const steps = again.filter(isAgents).map(({ id, name, agent }) => {
    const view = run.steps.find(({ stepId }) => stepId === id);
    return { name, agent, hasRun: view !== undefined && view.round > 0, cost: view?.cost ?? null };
  });
  const ran = steps.filter(({ hasRun }) => hasRun);
  if (ran.length === 0) return "No agent has done these steps yet, so nobody knows their cost.";
  const known = ran.flatMap(({ cost }) => (cost === null ? [] : [cost]));
  if (known.length === 0) return "The app does not know what these steps cost the last time.";
  const cost = known.reduce((sum, one) => sum + one, 0);
  const costMissingFor = [...new Set(ran.flatMap((one) => (one.cost === null ? [one.agent] : [])))];
  const sum = `The last time these steps cost: ${costLine({ cost, costMissingFor })}`;
  const others = steps.flatMap(({ name, hasRun }) => (hasRun ? [] : [quoted(showSentence(name))]));
  if (others.length === 0) return sum;
  const has = others.length === 1 ? "has not run yet, so its" : "have not run yet, so their";
  return `${sum} ${listed(others)} ${has} cost is not in it.`;
}

/**
 * Kept steps that may work again all the same, with the step that can send the work back to them. A
 * loop does everything after the step that it leads to again.
 */
export function mayWorkAgain(
  workflow: Workflow,
  again: readonly Step[],
): ReadonlyMap<string, string> {
  const running = new Set(again.map(({ id }) => id));
  const found = new Map<string, string>();
  // A step that works again can have a loop of its own, further back. So look until nothing is new.
  for (let before = -1; before !== running.size;) {
    before = running.size;
    for (const { from, backTo } of workflow.loops.filter((loop) => running.has(loop.from))) {
      for (const id of [backTo, ...stepsAfter(workflow, backTo)]) {
        if (!running.has(id)) found.set(id, from);
        running.add(id);
      }
    }
  }
  const nameOf = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  return new Map([...found].map(([id, from]) => [id, nameOf(from)]));
}

// The marks of the design: a ring for what rests, a full dot for what will be at work.
const marks = {
  kept: "border-line-loud",
  again: "border-info bg-info",
};

interface StepListProps {
  readonly title: string;
  readonly mark: keyof typeof marks;
  readonly steps: readonly Step[];
  readonly run: RunView;
  /** The steps that may work again, with the name of the step that sends them back. */
  readonly back?: ReadonlyMap<string, string> | undefined;
  readonly children?: ReactNode;
}

const saidOf = (
  { kind, id }: Step,
  { mark, run, back }: Omit<StepListProps, "title" | "steps">,
) => {
  if (mark === "again") return kind === "question" ? "You are asked again." : "";
  const answer = kind === "question" ? run.steps.find(({ stepId }) => stepId === id)?.line : "";
  const sentBy = back?.get(id);
  const more = sentBy === undefined ? "" : `May work again if ${quoted(sentBy)} sends it back.`;
  return `${answer ?? ""} ${more}`.trim();
};

function StepList({ title, mark, steps, run, back, children }: StepListProps) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-[1_1_12rem] flex-col gap-2 rounded-lg border px-3 py-2.5 text-sm"
    >
      <h3 className="text-[0.8125rem] font-bold">{title}</h3>
      <ul className="flex flex-col gap-0.5">
        {steps.map((step) => {
          const said = saidOf(step, { mark, run, back });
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
  const back = mayWorkAgain(run.workflow, again);
  return (
    <div className="flex flex-wrap gap-2.5">
      <StepList title="Kept as is" mark="kept" steps={kept} {...{ run, back }} />
      <StepList title="Runs again" mark="again" steps={again} run={run}>
        <p className="text-xs text-muted-foreground">
          {costAgain(run, again)}
          {back.size === 0 ? "" : " Work that is sent back costs more."}
        </p>
      </StepList>
    </div>
  );
}

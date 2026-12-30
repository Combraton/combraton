import type { Step } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";

import { type ChatProblem, useHost, type WorkPlace } from "../host.ts";
import { checkedLook, ranLook } from "../drawing/looks.ts";
import { twoRuns } from "../drawing/path-cards.ts";
import { sharedSteps } from "../drawing/two-paths.ts";
import { answering } from "../needs-you/answer-key.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { useModelName, workerName } from "../parts/model-name.ts";
import { goalOfRun, stepName, takenFrom } from "../work/reading.ts";
import { CopyReport } from "./copy-report.tsx";
import { Facts, Remarks, Result } from "./facts.tsx";
import { isToldAsFailure } from "./failure.tsx";
import { StopStep } from "./stop-step.tsx";

/** A step of a run, as the parts of its panel need it. */
export interface StepOfRun {
  readonly work: WorkView;
  readonly run: RunView;
  readonly view: StepView;
  readonly step: Step | undefined;
  /** The agent's name, or `null` for a command and a question. */
  readonly who: string | null;
  /** Whether the drawing shows both paths. */
  readonly isBoth?: boolean;
}

/** What stands under the name of a step: its state, time and cost in one line, and its result. */
export function StepAbout({
  work,
  run,
  view,
  step,
  who,
  isBoth = false,
  place = null,
}: StepOfRun & {
  /** Which step of how many. A normal chat has none. */
  readonly place?: string | null;
}) {
  const runs = isBoth ? twoRuns(work) : null;
  // The one card of a shared step says the same: what a check of one path says is not for both.
  const isShared = runs !== null && sharedSteps(runs.first, runs.second).has(view.stepId);
  const checked = isShared ? null : checkedLook(step, view, run);
  const state = checked ?? ranLook(step, view, takenFrom(work, run, view));
  const nameOf = useModelName();
  const worked =
    view.worksWith && step && "agent" in step
      ? workerName({ agent: step.agent, ...view.worksWith }, nameOf)
      : who;
  return (
    <>
      <Facts {...{ view, place, state }} who={worked} />
      {/* Why an agent's step failed is said in the red box, and only there. */}
      {who !== null && isToldAsFailure(view) ? null : <Result view={view} />}
    </>
  );
}

/** The report to copy, as soon as there is something to report. */
export function Report({
  work,
  run,
  view,
  step,
  who,
  problems,
  whole,
}: StepOfRun & {
  readonly problems: readonly ChatProblem[];
  /** Whether all of the chat is loaded. */
  readonly whole: boolean;
}) {
  const { versions } = useHost();
  const agent = step && "agent" in step ? step.agent : null;
  if (view.state === "waiting") return null;
  return (
    <CopyReport
      runId={run.runId}
      stepId={view.stepId}
      facts={{
        goal: goalOfRun(work, run),
        step: stepName(run.workflow, view.stepId),
        who: who ?? (step?.kind === "question" ? "a question to you" : "a command"),
        round: view.round,
        state: ranLook(step, view, takenFrom(work, run, view)).word,
        line: view.line,
        warning: view.warning,
        problems,
        whole,
        versions: versions(agent),
      }}
    />
  );
}

/** Stop, while there is something to stop. */
export function Stop({ run: { runId }, view: { stepId, state, startedAt } }: StepOfRun) {
  if (state !== "working" && state !== "needsYou") return null;
  return <StopStep key={`${runId} ${stepId} ${startedAt}`} runId={runId} stepId={stepId} />;
}

/** What waits for the person in this step, and what they should know about it. */
export function Asks({
  work,
  run,
  view,
  onPlace,
}: StepOfRun & { readonly onPlace: (place: Partial<WorkPlace>) => void }) {
  const { runId } = run;
  const requests = run.requests.filter((request) => request.stepId === view.stepId);
  const from = takenFrom(work, run, view);
  if (requests.length === 0 && from === null && view.warning === null) return null;
  return (
    // A long command makes it scroll: what is allowed here can be read to its end first. A remark alone
    // is as high as its text, up to a limit that leaves room for the rest.
    <div
      tabIndex={-1}
      {...answering("card")}
      className={`flex flex-col gap-3 overflow-auto px-4 pt-1.75 pb-3 outline-none ${requests.length === 0 ? "max-h-32 shrink-0" : "min-h-0"}`}
    >
      <Remarks warning={view.warning} takenFrom={from} />
      {requests.map((request) => (
        <RequestButtons
          key={request.requestId}
          run={run}
          request={request}
          canPutOff
          // What the head says already is not said a second time.
          titled={requests.length > 1 || request.title !== view.line}
          onOpenChat={(id) => onPlace({ runId, stepId: id })}
        />
      ))}
    </div>
  );
}

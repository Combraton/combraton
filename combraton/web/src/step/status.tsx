import type { Step } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";

import { type ChatProblem, useHost, type WorkPlace } from "../host.ts";
import { ranLook } from "../drawing/cards.ts";
import { answering } from "../needs-you/answer-key.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { stepName, takenFrom } from "../work/reading.ts";
import { CopyReport } from "./copy-report.tsx";
import { Facts } from "./facts.tsx";
import { problemSentence } from "./problem-sentence.ts";
import { StopStep } from "./stop-step.tsx";
import { WentWrong } from "./went-wrong.tsx";

interface StatusProps {
  readonly work: WorkView;
  readonly run: RunView;
  readonly view: StepView;
  readonly step: Step | undefined;
  /** The agent's name, or `null` for a command and a question. */
  readonly who: string | null;
  readonly problems: readonly ChatProblem[];
  /** Whether all of the chat is loaded. */
  readonly whole: boolean;
  /** A normal chat shown as a drawing has no run, so nothing of a run can be done with it. */
  readonly plain: boolean;
  /** Shows the lines of the chat that went wrong. */
  readonly onProblems: () => void;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

// The last failure of a chat is of use when its step failed, and the step's line says why it did.
// A review that did not approve has failed for the reason it gave, not for something in its chat.
function failureOf(view: StepView, problems: readonly ChatProblem[]): ChatProblem | null {
  if (view.state !== "failed" || view.line.startsWith("Not approved")) return null;
  return problems.at(-1) ?? null;
}

// The report to copy, as soon as there is something to report.
function Report({ work, run, view, step, who, problems, whole }: StatusProps) {
  const { versions } = useHost();
  const agent = step && "agent" in step ? step.agent : null;
  if (view.state === "waiting") return null;
  return (
    <div className="flex">
      <CopyReport
        runId={run.runId}
        stepId={view.stepId}
        facts={{
          goal: work.goal,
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
    </div>
  );
}

// Stop while there is something to stop.
function Stop({ run: { runId }, view: { stepId, state, startedAt } }: StatusProps) {
  if (state !== "working" && state !== "needsYou") return null;
  return (
    <div className="flex">
      <StopStep key={`${runId} ${stepId} ${startedAt}`} runId={runId} stepId={stepId} />
    </div>
  );
}

/** The state of a step and what the person can do about it now: answer it, stop it, or report it. */
export function Status(props: StatusProps) {
  const { work, run, view, who, problems, plain, onProblems, onPlace } = props;
  const { runId } = run;
  const requests = run.requests.filter((request) => request.stepId === view.stepId);
  const from = takenFrom(work, run, view);
  const failure = failureOf(view, problems);
  const sentence = failure ? problemSentence(failure) : null;
  // Said once, and in the place that leads to the line.
  const line = sentence === view.line ? "" : view.line;
  return (
    // A long command makes it scroll: what is allowed here can be read to its end first.
    <div
      tabIndex={-1}
      {...answering("card")}
      className="flex min-h-0 flex-col gap-3 overflow-auto px-3 py-2 outline-none"
    >
      <Facts
        view={{ ...view, line }}
        who={who}
        state={ranLook(props.step, view, from)}
        takenFrom={from}
      />
      {plain ? null : <Stop {...props} />}
      {failure && sentence !== null ? (
        <WentWrong
          ofChat
          sentence={sentence}
          output={failure.output}
          go={{ words: "Go to it", to: onProblems }}
        />
      ) : null}
      {requests.map((request) => (
        <RequestButtons
          key={request.requestId}
          runId={runId}
          request={request}
          // What the line above says already is not said a second time.
          titled={requests.length > 1 || request.title !== view.line}
          onOpenChat={(id) => onPlace({ runId, stepId: id })}
        />
      ))}
      {plain ? null : <Report {...props} />}
    </div>
  );
}

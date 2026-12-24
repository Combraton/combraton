// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
import { agentNames, goingOn } from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";
import { PauseIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { TroubleActions } from "./trouble-actions.tsx";
import { nextSentence } from "./trouble-words.ts";

// Another pause than the one before, which starts afresh: no old note, and buttons that work. An
// update of the run alone leaves it the same. After another try the step has other times.
function pauseKey(run: RunView, { why, stepId, text, output }: Pause): string {
  const step = run.steps.find((one) => one.stepId === stepId);
  return JSON.stringify([why, stepId, text, output, step?.round, step?.startedAt, step?.endedAt]);
}

function Next({
  run,
  pause,
  resetsAt,
}: {
  readonly run: RunView;
  readonly pause: Pause;
  readonly resetsAt: string | null;
}) {
  // The time is read once: the sentence must not change under the person's eyes.
  const [now] = useState(() => Date.now());
  const step = run.workflow.steps.find((one) => one.id === pause.stepId);
  const agent = step && "agent" in step ? agentNames[step.agent] : null;
  const { unproved } = goingOn(run.workflow.steps, pause);
  const sentence = nextSentence(pause, { agent, unproved, resetsAt, now });
  return sentence === null ? null : <p className="w-full text-sm">{sentence}</p>;
}

/** Why a run stands still, what to do next, what a failed command printed, and the buttons. */
export function TroubleNote({
  run,
  pause,
  projectId,
}: {
  readonly run: RunView;
  readonly pause: Pause;
  readonly projectId: string;
}) {
  const { ChatProblems } = useHost();
  const stopped = pause.why === "youStopped";
  const Icon = stopped ? PauseIcon : TriangleAlertIcon;
  // Only a usage limit says something in its chat that is needed here: when it ends.
  const limited = pause.why === "limitReached";
  const chatId = run.steps.find((one) => one.stepId === pause.stepId)?.chatId ?? null;
  return (
    <section
      aria-label="Why the run is paused"
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2 ${stopped ? "border-warning/48 bg-warning/8" : "border-error/48 bg-error-surface"}`}
    >
      <p className="flex min-w-64 flex-1 gap-2 text-sm font-medium">
        <Icon
          aria-hidden
          className={`mt-0.5 size-4 shrink-0 ${stopped ? "text-warning" : "text-error"}`}
        />
        <span>Paused. {pause.text}</span>
      </p>
      <ChatProblems chatId={limited ? chatId : null}>
        {(problems) => (
          <Next
            run={run}
            pause={pause}
            resetsAt={problems.findLast((one) => one.resetsAt)?.resetsAt ?? null}
          />
        )}
      </ChatProblems>
      <TroubleActions key={pauseKey(run, pause)} run={run} pause={pause} projectId={projectId} />
      {pause.output === null ? null : (
        <details className="w-full text-xs" open={pause.why === "prepareFailed"}>
          <summary className="cursor-pointer text-muted-foreground">
            What the command printed
          </summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg border bg-background p-2 font-mono whitespace-pre-wrap">
            {pause.output}
          </pre>
        </details>
      )}
    </section>
  );
}

// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
import { goingOn } from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";
import { PauseIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { Strip } from "../bars/strip.tsx";
import { useHost } from "../host.ts";
import { TroubleActions } from "./trouble-actions.tsx";
import { agentOf, latestReset, nextSentence } from "./trouble-words.ts";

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
  const { unproved } = goingOn(run.workflow.steps, pause);
  const sentence = nextSentence(pause, { agent: agentOf(run, pause), unproved, resetsAt, now });
  return sentence === null ? null : <p className="w-full">{sentence}</p>;
}

// The person's own stop is no failure, so it is not red.
function Why({ pause }: { readonly pause: Pause }) {
  const stopped = pause.why === "youStopped";
  const Icon = stopped ? PauseIcon : TriangleAlertIcon;
  return (
    <p className="flex min-w-[min(16rem,100%)] flex-1 gap-2 font-semibold">
      <Icon
        aria-hidden
        className={`mx-0.5 mt-0.5 size-4 shrink-0 ${stopped ? "text-warning" : "text-error"}`}
      />
      <span className="wrap-anywhere">Paused. {pause.text}</span>
    </p>
  );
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
  // Only a usage limit says something in its chat that is needed here: when it ends.
  const limited = pause.why === "limitReached";
  const chatId = run.steps.find((one) => one.stepId === pause.stepId)?.chatId ?? null;
  return (
    <section aria-label="Why the run is paused" className="flex">
      <Strip edge={pause.why === "youStopped" ? "waiting" : "bad"}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-1.75">
          <Why pause={pause} />
          <ChatProblems chatId={limited ? chatId : null}>
            {(problems) => <Next run={run} pause={pause} resetsAt={latestReset(problems)} />}
          </ChatProblems>
          {pause.sides?.map(({ title, text }) => (
            <section key={title} className="w-full">
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap">{text}</p>
            </section>
          ))}
          <TroubleActions
            key={pauseKey(run, pause)}
            run={run}
            pause={pause}
            projectId={projectId}
          />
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
        </div>
      </Strip>
    </section>
  );
}

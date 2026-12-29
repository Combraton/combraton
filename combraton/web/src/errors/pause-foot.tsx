// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
import { goingOn, keysHidden, showSentence } from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";
import { useId, useState } from "react";

import { useHost } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { pausedStep, pauseKey, questionId } from "./paused-at.ts";
import { TroubleActions } from "./trouble-actions.tsx";
import { agentOf, latestReset, nextSentence } from "./trouble-words.ts";
import { usePauseActions } from "./use-pause-actions.ts";
import { WaysOn } from "./ways-on.tsx";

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
  return sentence === null ? null : <p>{sentence}</p>;
}

// The error usually stands at the end of what was printed.
const toItsEnd = (box: HTMLElement | null) => {
  if (box) box.scrollTop = box.scrollHeight;
};

// Both sides of a disagreement, and what a command printed where no step shows it.
function Told({ pause, isOfStep }: { readonly pause: Pause; readonly isOfStep: boolean }) {
  return (
    <>
      {pause.sides ? (
        // Two long texts scroll here, so that the first way on stays in sight below them.
        <div
          role="region"
          aria-label="Both sides"
          tabIndex={0}
          className="flex max-h-28 shrink-0 flex-col gap-1.5 overflow-auto rounded-lg border bg-background px-2.5 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {pause.sides.map(({ title, text }) => (
            <section key={title}>
              <h4 className="font-semibold wrap-anywhere">{showSentence(keysHidden(title))}</h4>
              <p className="whitespace-pre-wrap wrap-anywhere">{keysHidden(text)}</p>
            </section>
          ))}
        </div>
      ) : null}
      {pause.output === null || isOfStep ? null : (
        <section>
          <h4 className="font-semibold">What the command printed</h4>
          <pre
            ref={toItsEnd}
            role="region"
            aria-label="What the command printed"
            tabIndex={0}
            className="mt-1 max-h-36 overflow-auto rounded-lg border bg-background p-2 font-mono text-xs whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {keysHidden(pause.output)}
          </pre>
        </section>
      )}
    </>
  );
}

interface PauseFootProps {
  readonly run: RunView;
  readonly pause: Pause;
  readonly projectId: string;
}

function Ways({ run, pause, projectId }: PauseFootProps) {
  const actions = usePauseActions(run);
  const { unproved } = goingOn(run.workflow.steps, pause);
  const step = pausedStep(run);
  return (
    <>
      {unproved !== null && step !== null ? (
        <WaysOn {...{ run, pause, step, unproved, actions }} />
      ) : (
        <TroubleActions {...{ run, pause, projectId, actions }} />
      )}
      {actions.problem ? <ProblemNote problem={actions.problem} /> : null}
    </>
  );
}

// In a small window the question can be folded, to read what it is about. Under the lines of a check
// it is folded at first: they come before the decision.
const onlyInSmall = "[@media(min-height:860px)_and_(min-width:640px)]:hidden";
const foldedInSmall = "hidden [@media(min-height:860px)_and_(min-width:640px)]:flex";

/** Why a run stands still, what to do next, and the ways on. A run that goes on has none. */
export function PauseFoot({ run, pause, projectId }: PauseFootProps) {
  const { ChatProblems } = useHost();
  const step = pausedStep(run);
  const [isFolded, setFolded] = useState(step?.kind === "check");
  const id = useId();
  // Only a usage limit says something in its chat that is needed here: when it ends.
  const limited = pause.why === "limitReached";
  const chatId = run.steps.find((one) => one.stepId === step?.id)?.chatId ?? null;
  return (
    <section
      id={questionId(run)}
      ref={keepKeyboard}
      tabIndex={-1}
      aria-labelledby={id}
      className={`flex max-h-[50dvh] shrink-0 flex-col gap-2 overflow-auto border-t bg-card px-4 pt-3 pb-3.5 text-[0.8125rem] outline-none ${breakButtons}`}
    >
      <div className="flex items-center gap-2">
        <h3 id={id} className="min-w-0 flex-1 text-[0.9375rem] font-bold">
          {pause.actions.every((action) => action === "end")
            ? "The run cannot go on."
            : "The run waits. What should happen now?"}
        </h3>
        <Button
          look={isFolded ? "attention" : "quiet"}
          size="small"
          aria-expanded={!isFolded}
          className={onlyInSmall}
          onClick={() => setFolded(!isFolded)}
        >
          {isFolded ? "Decide" : "Hide"}
        </Button>
      </div>
      <div className={`flex-col gap-2 ${isFolded ? foldedInSmall : "flex"}`}>
        <p className="font-medium wrap-anywhere">{showSentence(keysHidden(pause.text))}</p>
        <ChatProblems chatId={limited ? chatId : null}>
          {(problems) => <Next run={run} pause={pause} resetsAt={latestReset(problems)} />}
        </ChatProblems>
        <Told pause={pause} isOfStep={step?.kind === "check"} />
        <Ways key={pauseKey(run, pause)} {...{ run, pause, projectId }} />
      </div>
    </section>
  );
}

/** The same at the foot of the panel of the step at which the run stands still, and nowhere else. */
export function PausedHere({
  run,
  stepId,
  projectId,
}: {
  readonly run: RunView | null;
  /** `null` for the panel of the whole workflow, which has the pauses that are at no step. */
  readonly stepId: string | null;
  readonly projectId: string;
}) {
  if (run === null || run.pause === null) return null;
  return (pausedStep(run)?.id ?? null) === stepId ? (
    <PauseFoot {...{ run, projectId }} pause={run.pause} />
  ) : null;
}

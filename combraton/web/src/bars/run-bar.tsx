// The bar under a run that has not reached its end: who works, what it took, Stop and Answer.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { RunsBeside } from "../again/old-run.tsx";
import { useCalls } from "../calls.ts";
import { AtWorkPlace } from "../drawing/large-places.tsx";
import { pausedWords, pausePlace, questionId } from "../errors/paused-at.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { useSend } from "../use-send.ts";
import { openRequests } from "../work/reading.ts";
import { Bar, barLine, barTitle } from "./bar.tsx";
import { EndedRun } from "./ended-run.tsx";
import { OtherPath } from "./other-path.tsx";
import { firstLine, type RunLine, spentWords, stillWorking } from "./run-words.ts";

// What can be stopped: what works, and what waits for an answer.
const atWork = (run: RunView) =>
  run.steps.filter((step) => step.state === "working" || step.state === "needsYou");

/** The key of its button to stop: other steps at work make another one, not pressed yet. */
export const workKey = (run: RunView) =>
  atWork(run)
    .map(({ stepId, startedAt }) => `${stepId} ${startedAt}`)
    .join();

/** Stops every agent and command that is at work. The run then waits for the person. */
export function StopButton({ run }: { readonly run: RunView }) {
  const { stopStep } = useCalls();
  const sending = useSend();
  const steps = atWork(run);
  if (steps.length === 0) return null;
  const stop = () => Promise.all(steps.map(({ stepId }) => stopStep({ runId: run.runId, stepId })));
  return (
    <>
      <Button disabled={sending.off} onClick={() => void sending.send(stop)}>
        <SquareIcon aria-hidden />
        {run.pause ? "Stop what still works" : "Stop"}
      </Button>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

/** Leads to the question of a paused run. A run that goes on has no such button. */
export function DecideButton({
  run,
  onPlace,
  isBoth = false,
}: {
  readonly run: RunView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** Two paths are on the screen, and both stay there. */
  readonly isBoth?: boolean;
}) {
  if (run.pause === null || run.endedAt !== null) return null;
  const decide = () => {
    // Where the question is open already, the press brings the keyboard to it.
    const question = document.getElementById(questionId(run));
    if (question?.checkVisibility()) {
      question.querySelector<HTMLElement>("[aria-expanded=false]")?.click();
      return question.focus();
    }
    const place = pausePlace(run);
    onPlace(isBoth ? { ...place, paths: "both" } : place);
  };
  return (
    <Button look="attention" onClick={decide}>
      Decide what to do
    </Button>
  );
}

/** How long the agents worked and what it cost. The clock runs with them. */
export function Spent({ run }: { readonly run: RunView }) {
  const now = useNow(run.steps.some(({ state }) => state === "working"));
  const words = spentWords(run, now);
  return words === null ? null : <p className={barLine}>{words}</p>;
}

/**
 * The words of a line, and its links. Each belongs to its step: when another step takes its place the
 * keyboard falls back to the bar, so that the next Enter does not open what nobody chose.
 */
export function RunWords({
  line: { words, spoken, links },
  onOpen,
}: {
  readonly line: RunLine;
  readonly onOpen: (stepId: string) => void;
}) {
  return (
    <>
      {spoken === undefined ? null : <span className="sr-only">{spoken} </span>}
      {words === "" ? null : <span aria-hidden={spoken !== undefined}>{words} </span>}
      {links.map(({ stepId, words: name }, index) => (
        <Fragment key={stepId}>
          {index === 0 ? null : index === links.length - 1 ? " and " : ", "}
          <button
            type="button"
            onClick={() => onOpen(stepId)}
            className="cursor-pointer rounded-sm text-start underline decoration-line-loud underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
          >
            {name}
          </button>
        </Fragment>
      ))}
    </>
  );
}

interface RunBarProps {
  readonly work: WorkView;
  readonly run: RunView;
  /** The name of the path, where the drawing shows two. */
  readonly path?: string | undefined;
  /** The whole workflow stands beside the drawing, with the result of this run and its receipt. */
  readonly isBeside: boolean;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** Opens a step of this run, as a click on its card does. */
  readonly onOpen: (stepId: string) => void;
  /** What was said about the last thing done to the drawing. */
  readonly said: ReactNode;
}

/** What happens now, with the way to the steps it is about, and what can be done. */
export function RunBar(props: RunBarProps) {
  const { run, path, onOpen, said } = props;
  const still = stillWorking(run);
  const pausedFor = run.pause === null ? null : pausedWords(run, run.pause).says;
  const isLost = useLost() !== null && run.endedAt === null;
  return (
    <Bar
      path={path}
      above={said}
      words={
        <>
          {isLost ? <p className={barTitle}>Not connected</p> : null}
          {run.state === "ended" ? (
            <EndedRun run={run} />
          ) : (
            <p className={isLost ? barLine : barTitle}>
              {isLost ? "Last seen: " : null}
              <RunWords line={firstLine(run)} onOpen={onOpen} />
            </p>
          )}
          {pausedFor === null ? null : <p className={barLine}>{pausedFor}</p>}
          {still ? (
            <p className={barLine}>
              <RunWords line={still} onOpen={onOpen} />
            </p>
          ) : null}
          <Spent run={run} />
        </>
      }
    >
      <Buttons {...props} />
    </Bar>
  );
}

function Buttons({ work, run, path, isBeside, onPlace }: RunBarProps) {
  const { openWork } = useHost();
  const { runId } = run;
  // Beside the bar of the other path each counts its own, and only the last one leads to both.
  const waiting = path ? run.requests.length : openRequests(work);
  const isLast = path === undefined || runId === work.runs.at(-1)?.runId;
  const goTo = (page: "receipt" | "compare") => () => openWork(work.workId, { page, runId });
  return (
    <>
      {/* With a name of its own this bar stands beside that of the other path. */}
      {path === undefined ? <OtherPath work={work} run={run} /> : null}
      {path === undefined ? <RunsBeside {...{ run, onPlace }} /> : null}
      {path === undefined ? <AtWorkPlace /> : null}
      {run.endedAt === null ? <StopButton key={workKey(run)} run={run} /> : null}
      {work.runs.length > 1 && isLast ? (
        <Button onClick={goTo("compare")}>Compare paths</Button>
      ) : null}
      <DecideButton run={run} onPlace={onPlace} isBoth={path !== undefined} />
      {run.endedAt === null || isBeside ? null : (
        <>
          <Button onClick={goTo("receipt")}>See the receipt</Button>
          <Button look="main" onClick={() => onPlace({ runId, whole: "result" })}>
            See the result
          </Button>
        </>
      )}
      {waiting > 0 ? (
        <Button look="attention" onClick={() => onPlace({ page: "needsYou", runId })}>
          Answer {waiting}
        </Button>
      ) : null}
    </>
  );
}

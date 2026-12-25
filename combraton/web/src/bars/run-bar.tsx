// The bar under a run that has not reached its end: who works, what it took, Stop and Answer.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { useSend } from "../use-send.ts";
import { openRequests } from "../work/reading.ts";
import { Bar, barLine, barTitle } from "./bar.tsx";
import { firstLine, spentWords, workingWords } from "./run-words.ts";

// What can be stopped: what works, and what waits for an answer.
const atWork = (run: RunView) =>
  run.steps.filter((step) => step.state === "working" || step.state === "needsYou");

// Other steps at work make another button, which has not been pressed yet.
const workKey = (run: RunView) =>
  atWork(run)
    .map(({ stepId, startedAt }) => `${stepId} ${startedAt}`)
    .join();

/** Stops every agent and command that is at work. The run then waits for the person. */
function StopButton({ run, words }: { readonly run: RunView; readonly words: string }) {
  const { stopStep } = useCalls();
  const sending = useSend();
  const steps = atWork(run);
  if (steps.length === 0) return null;
  const stop = () => Promise.all(steps.map(({ stepId }) => stopStep({ runId: run.runId, stepId })));
  return (
    <>
      <Button disabled={sending.off} onClick={() => void sending.send(stop)}>
        <SquareIcon aria-hidden />
        {words}
      </Button>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

/** How long the agents worked and what it cost, and who still works. The clock runs with them. */
export function Spent({ run }: { readonly run: RunView }) {
  const now = useNow(run.steps.some(({ state }) => state === "working"));
  const words = [workingWords(run), spentWords(run, now)].filter((one) => one !== null);
  return words.length === 0 ? null : <p className={barLine}>{words.join(" ")}</p>;
}

/** What happens now, in one line for the eye and in the run's own sentence for a screen reader. */
export function RunBar({
  work,
  run,
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { openWork } = useHost();
  const first = firstLine(run);
  const waiting = openRequests(work);
  const { runId } = run;
  return (
    <Bar
      words={
        <>
          <p className={barTitle}>
            <span aria-hidden={first !== run.now && run.pause === null}>{first}</span>
            {first === run.now || run.pause ? null : <span className="sr-only">{run.now}</span>}
          </p>
          <Spent run={run} />
        </>
      }
    >
      {run.endedAt === null ? (
        <StopButton
          key={workKey(run)}
          run={run}
          words={run.pause ? "Stop what still works" : "Stop"}
        />
      ) : (
        <Button
          look="main"
          size="big"
          onClick={() => openWork(work.workId, { page: "receipt", runId })}
        >
          See the receipt
        </Button>
      )}
      {waiting > 0 ? (
        <Button look="attention" onClick={() => onPlace({ page: "needsYou", runId })}>
          Answer {waiting}
        </Button>
      ) : null}
    </Bar>
  );
}

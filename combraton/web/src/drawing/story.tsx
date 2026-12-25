import type { RunView, WorkView } from "@combraton/drawing/views";
import { PlayIcon, SquareIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { whyNotRun } from "../edit/checks.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { TroubleNote } from "../errors/trouble-note.tsx";
import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { RunEnd } from "./run-end.tsx";
import { waitSentence } from "./words.ts";

function RunButton({
  work,
  starting,
  onRun,
}: {
  readonly work: WorkView;
  readonly starting: boolean;
  readonly onRun: () => void;
}) {
  const edits = useDrawingEdits(work);
  const { agents } = useHost();
  const { workflow, values, drawnBy } = work;
  // What runs is what the server has, so it has to be what the page shows, with nothing missing.
  const held = workflow ? whyNotRun(edits, { workflow, values }, work.version) : null;
  const broken = work.problems.filter((one) => one.level === "mustFix");
  const more = broken.length > 1 ? ` And ${broken.length - 1} more to mend.` : "";
  const unready = `${broken[0]?.text ?? "This drawing cannot run yet."}${more}`;
  const why = held ?? (work.canRun ? null : unready);
  const off = drawnBy?.isDrawing
    ? `Run is off while ${agentNames[drawnBy.agent]} draws.`
    : why && `Run is off. ${why}`;
  const waits = off === null ? waitSentence(work, agents) : null;
  return (
    <div className="flex items-center gap-3">
      <div id="why-not-run" className="min-w-0 flex-1 text-sm">
        <p>{off ?? "Not started. Nothing runs until you press Run."}</p>
        {waits === null ? null : <p className="text-muted-foreground">{waits}</p>}
      </div>
      {/* While starting it stays switched on, so that it keeps the keyboard for afterwards. */}
      <Button
        look="main"
        aria-describedby="why-not-run"
        aria-disabled={starting}
        disabled={off !== null}
        onClick={starting ? undefined : onRun}
      >
        <PlayIcon aria-hidden />
        {starting ? "Starting…" : "Run"}
      </Button>
    </div>
  );
}

// What can be stopped: what works, and what waits for an answer.
const atWork = (run: RunView) =>
  run.steps.filter((step) => step.state === "working" || step.state === "needsYou");

/** Stops every agent and command that is at work. The run then waits for the person. */
function StopButton({ run, words }: { readonly run: RunView; readonly words: string }) {
  const { stopStep } = useCalls();
  const sending = useSend();
  const steps = atWork(run);
  if (steps.length === 0) return null;
  const stop = () => Promise.all(steps.map(({ stepId }) => stopStep({ runId: run.runId, stepId })));
  return (
    <>
      <Button size="small" disabled={sending.off} onClick={() => void sending.send(stop)}>
        <SquareIcon aria-hidden />
        {words}
      </Button>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

// The one sentence about now, with what can be done about it.
function Now({ work, run }: { readonly work: WorkView; readonly run: RunView }) {
  const { openWork } = useHost();
  // Other steps at work make another button, which has not been pressed yet.
  const key = atWork(run)
    .map(({ stepId, startedAt }) => `${stepId} ${startedAt}`)
    .join();
  if (run.pause) {
    return (
      <>
        <TroubleNote run={run} pause={run.pause} projectId={work.projectId} />
        <div className="flex flex-wrap items-center justify-end gap-2 empty:hidden">
          <StopButton key={key} run={run} words="Stop what still works" />
        </div>
      </>
    );
  }
  if (run.state === "done" || run.mergedAt !== null)
    return <RunEnd key={run.runId} work={work} run={run} />;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="min-w-0 flex-1 text-sm font-semibold">{run.now}</p>
      {run.endedAt === null ? (
        <StopButton key={key} run={run} words="Stop" />
      ) : (
        <Button
          size="small"
          onClick={() => openWork(work.workId, { page: "receipt", runId: run.runId })}
        >
          See the receipt
        </Button>
      )}
    </div>
  );
}

/** The top of a drawing: what it is for in plain words, then what happens right now. */
export function Story({
  work,
  run,
  summary,
  inTurn,
  plain,
  starting,
  onRun,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly summary: string;
  /** Why steps that change files wait for each other, where the person could wonder. */
  readonly inTurn: string | null;
  /** A normal chat shown as a drawing: nothing of a run can be done with it. */
  readonly plain: boolean;
  readonly starting: boolean;
  readonly onRun: () => void;
}) {
  return (
    <header className="flex flex-col gap-2">
      <p className="text-base leading-6 text-pretty">{summary}</p>
      {inTurn === null ? null : <p className="text-sm text-muted-foreground">{inTurn}</p>}
      {plain ? (
        <p className="text-sm font-semibold">{run?.now}</p>
      ) : run ? (
        <Now work={work} run={run} />
      ) : (
        <RunButton work={work} starting={starting} onRun={onRun} />
      )}
    </header>
  );
}

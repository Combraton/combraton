import type { RunView, WorkView } from "@combraton/drawing/views";
import { PlayIcon, SquareIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { TroubleNote } from "../errors/trouble-note.tsx";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

function RunButton({
  work,
  starting,
  onRun,
}: {
  readonly work: WorkView;
  readonly starting: boolean;
  readonly onRun: () => void;
}) {
  const broken = work.problems.filter((one) => one.level === "mustFix");
  const more = broken.length > 1 ? ` And ${broken.length - 1} more to mend.` : "";
  const why = work.canRun ? null : `${broken[0]?.text ?? "This drawing cannot run yet."}${more}`;
  return (
    <div className="flex items-center gap-3">
      <p id="why-not-run" className="min-w-0 flex-1 text-sm">
        {why === null ? "Not started. Nothing runs until you press Run." : `Run is off. ${why}`}
      </p>
      {/* While starting it stays switched on, so that it keeps the keyboard for afterwards. */}
      <Button
        look="main"
        aria-describedby="why-not-run"
        aria-disabled={starting}
        disabled={why !== null}
        onClick={starting ? undefined : onRun}
      >
        <PlayIcon aria-hidden />
        {starting ? "Starting…" : "Run"}
      </Button>
    </div>
  );
}

/** Stops every agent and command that works right now. The run then waits for the person. */
function StopButton({ run }: { readonly run: RunView }) {
  const { stopStep } = useCalls();
  const sending = useSend();
  const working = run.steps.filter((step) => step.state === "working");
  if (working.length === 0) return null;
  const stop = () =>
    Promise.all(working.map(({ stepId }) => stopStep({ runId: run.runId, stepId })));
  return (
    <>
      <Button size="small" disabled={sending.off} onClick={() => void sending.send(stop)}>
        <SquareIcon aria-hidden />
        Stop
      </Button>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

// The one sentence about now, with what can be done about it.
function Now({ work, run }: { readonly work: WorkView; readonly run: RunView }) {
  const { openWork } = useHost();
  if (run.pause) return <TroubleNote run={run} pause={run.pause} />;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="min-w-0 flex-1 text-sm font-semibold">{run.now}</p>
      {run.endedAt === null ? (
        <StopButton run={run} />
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
  plain,
  starting,
  onRun,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly summary: string;
  /** A normal chat shown as a drawing: nothing of a run can be done with it. */
  readonly plain: boolean;
  readonly starting: boolean;
  readonly onRun: () => void;
}) {
  return (
    <header className="flex flex-col gap-2">
      <p className="text-base leading-6 text-pretty">{summary}</p>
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

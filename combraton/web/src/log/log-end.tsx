// What stands after the last line of the log: who works now, what waits for the person, and the end.
import { showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { drawnPaths } from "../drawing/two-paths.ts";
import type { WorkPlace } from "../host.ts";
import { askFrame } from "../needs-you/answer-buttons.tsx";
import { answering } from "../needs-you/answer-key.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { breakButtons, Button } from "../parts/button.tsx";
import { useReceipt } from "../receipt/use-receipt.ts";
import { EndCard, Proof } from "./end-card.tsx";
import { LogRow } from "./log-row.tsx";
import { stepToTryAgain } from "./log-steps.ts";
import { Who } from "./who.tsx";

type OnPlace = (place: Partial<WorkPlace>) => void;

function Live({ run }: { readonly run: RunView }) {
  return run.steps
    .filter(({ state }) => state === "working")
    .map(({ stepId, line, doing }) => (
      <LogRow key={stepId} at={null} who={<Who stepId={stepId} />}>
        <p className="flex min-h-6.5 items-start gap-2.5 px-1.5 py-0.5 leading-5.5 text-soft">
          <span
            aria-hidden
            className="mt-2 size-1.5 shrink-0 rounded-full bg-info motion-safe:animate-pulse"
          />
          <span className="min-w-0 wrap-anywhere">{doing ?? (line === "" ? "Working" : line)}</span>
        </p>
      </LogRow>
    ));
}

function Asks({
  work,
  run,
  onOpenStep,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onOpenStep: (stepId: string) => void;
}) {
  // Two paths can ask the same at the same step.
  const path = work.runs.length > 1 ? drawnPaths[run.path] : undefined;
  return run.requests.map((request) => (
    <section
      key={request.requestId}
      aria-label="Needs you"
      {...answering("list")}
      className={`mt-2 flex flex-col gap-2 px-3 pt-2.5 pb-3.5 has-data-put-off:border-transparent has-data-put-off:bg-transparent has-data-put-off:p-0 ${askFrame}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
        <Who stepId={request.stepId} />
        {path ? <b>{path}</b> : null}
      </div>
      <RequestButtons
        run={run}
        request={request}
        canPutOff
        path={path}
        titled
        onOpenChat={onOpenStep}
      />
    </section>
  ));
}

// Another path starts from a finished step, in its panel. After a merge no other one can go there.
function NextWays({ work, run, onPlace }: EndProps) {
  const { runId } = run;
  const stepId = stepToTryAgain(run.workflow);
  const isClosed = run.mergedAt !== null || run.folderRemoved === true || stepId === null;
  return (
    <div className={`flex flex-wrap gap-2 pt-1 ${breakButtons}`}>
      <Button look="main" size="small" onClick={() => onPlace({ page: "receipt", runId })}>
        See the receipt
      </Button>
      {work.runs.length > 1 ? (
        <Button size="small" onClick={() => onPlace({ page: "compare", runId })}>
          Compare paths
        </Button>
      ) : isClosed ? null : (
        <Button size="small" onClick={() => onPlace({ runId, stepId })}>
          Try another plan
        </Button>
      )}
    </div>
  );
}

interface EndProps {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onPlace: OnPlace;
}

// Only the receipt knows whether a check still proves what there is now.
function Done(props: EndProps) {
  const { value: receipt, problem } = useReceipt(props.run);
  const count = receipt?.proved.length ?? 0;
  const passes = count === 1 ? " and its check passes" : " and its checks pass";
  return (
    <EndCard label="Done" title={`${props.work.title} is finished${count === 0 ? "" : passes}.`}>
      {receipt ? <Proof {...receipt} /> : null}
      {problem ? (
        <p className="text-[0.8125rem] text-soft">What was proved could not be read.</p>
      ) : null}
      <NextWays {...props} />
    </EndCard>
  );
}

function Over(props: EndProps) {
  const { run, onPlace } = props;
  if (run.pause !== null) {
    const { stepId } = run.pause;
    return (
      <EndCard label="Paused" title="Nothing goes on until you say how.">
        <div className={`pt-1 ${breakButtons}`}>
          <Button size="small" onClick={() => onPlace({ runId: run.runId, stepId })}>
            Decide in the drawing
          </Button>
        </div>
      </EndCard>
    );
  }
  if (run.endedAt === null) return null;
  if (run.state !== "done") {
    return (
      <EndCard label="Ended" title={showSentence(run.now)}>
        <NextWays {...props} />
      </EndCard>
    );
  }
  return <Done {...props} />;
}

/** The end of the log, which grows below the last line. */
export function LogEnd({
  onOpenStep,
  ...props
}: EndProps & { readonly onOpenStep: (stepId: string) => void }) {
  return (
    <>
      <Live run={props.run} />
      <Asks work={props.work} run={props.run} onOpenStep={onOpenStep} />
      <Over {...props} />
    </>
  );
}

// What stands after the last line of the log: who works now, what waits for the person, and the end.
import { showSentence } from "@combraton/drawing";
import type { Receipt, RunView, WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { drawnPaths } from "../drawing/two-paths.ts";
import type { WorkPlace } from "../host.ts";
import { answering } from "../needs-you/answer-key.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { breakButtons, Button } from "../parts/button.tsx";
import { useReceipt } from "../receipt/use-receipt.ts";
import { LogRow } from "./log-row.tsx";
import { stepToTryAgain } from "./log-steps.ts";
import { Who } from "./who.tsx";

type OnPlace = (place: Partial<WorkPlace>) => void;

function Live({ run }: { readonly run: RunView }) {
  return run.steps
    .filter(({ state }) => state === "working")
    .map(({ stepId, line }) => (
      <LogRow key={stepId} at={null} who={<Who stepId={stepId} />}>
        <p className="flex min-h-6.5 items-start gap-2.5 px-1.5 py-0.5 leading-5.5 text-soft">
          <span
            aria-hidden
            className="mt-2 size-1.5 shrink-0 rounded-full bg-info motion-safe:animate-pulse"
          />
          <span className="min-w-0 wrap-anywhere">{line === "" ? "Working" : line}</span>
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
      className="mt-2 flex flex-col gap-2 rounded-xl border border-warning bg-card px-3 pt-2.5 pb-3.5 has-data-put-off:border-transparent has-data-put-off:bg-transparent has-data-put-off:p-0"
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

function Card({
  label,
  title,
  children,
}: {
  /** The word in front, which also names the card. */
  readonly label: string;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="mt-2 flex flex-col gap-1.5 rounded-xl border border-line-strong bg-card px-3.25 py-2.75 text-sm"
    >
      <p className="wrap-anywhere">
        <b>{label}:</b> {title}
      </p>
      {children}
    </section>
  );
}

function Proof({ proved, notProved }: Pick<Receipt, "proved" | "notProved">) {
  const nothing = "Nothing was proved, because no check ran.";
  const lines = [
    ...proved.map(({ name, line }) => ({ text: `Proved: ${name}. ${line}`, dot: "bg-success" })),
    ...notProved.map((text) => ({ text: `Not proved: ${text}`, dot: "bg-muted-foreground/50" })),
  ];
  const shown = lines.length === 0 ? [{ text: nothing, dot: "bg-muted-foreground/50" }] : lines;
  return (
    <ul className="text-[0.8125rem] text-soft">
      {shown.map(({ text, dot }) => (
        <li key={text} className="flex items-start gap-2 leading-5.5">
          <span aria-hidden className={`mt-1.75 size-2 shrink-0 rounded-full ${dot}`} />
          <span className="min-w-0 wrap-anywhere">{text}</span>
        </li>
      ))}
    </ul>
  );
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
    <Card label="Done" title={`${props.work.title} is finished${count === 0 ? "" : passes}.`}>
      {receipt ? <Proof {...receipt} /> : null}
      {problem ? (
        <p className="text-[0.8125rem] text-soft">What was proved could not be read.</p>
      ) : null}
      <NextWays {...props} />
    </Card>
  );
}

function Over(props: EndProps) {
  const { run, onPlace } = props;
  if (run.pause !== null) {
    const { stepId } = run.pause;
    return (
      <Card label="Paused" title="Nothing goes on until you say how.">
        <div className={`pt-1 ${breakButtons}`}>
          <Button size="small" onClick={() => onPlace({ runId: run.runId, stepId })}>
            Decide in the drawing
          </Button>
        </div>
      </Card>
    );
  }
  if (run.endedAt === null) return null;
  if (run.state !== "done") {
    return (
      <Card label="Ended" title={showSentence(run.now)}>
        <NextWays {...props} />
      </Card>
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

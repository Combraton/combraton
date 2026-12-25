import { showSentence } from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { PageButtons, PageColumn, PageGround } from "../parts/page.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useStateFor } from "../use-state-for.ts";
import { PathSwitch } from "../work/path-switch.tsx";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { textToCopy } from "./account.ts";
import type { Decided } from "./notes.tsx";
import { Sections } from "./sections.tsx";
import { MergedNote, type Merged } from "./take-notes.tsx";
import { TakePath } from "./take-path.tsx";
import { useReceipt } from "./use-receipt.ts";
import { thePath } from "./words.ts";

type Copied = "no" | "yes" | "refused";

// Copying can be refused by the browser. Then the text stands there to be marked by hand.
function CopyText({ text }: { readonly text: () => string }) {
  const { copyText } = useHost();
  const [copied, setCopied] = useState<Copied>("no");
  const copy = () =>
    void copyText(text()).then(
      () => setCopied("yes"),
      () => setCopied("refused"),
    );
  return (
    <>
      <Button size="small" onClick={copy}>
        <CopyIcon aria-hidden />
        Copy as text
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {copied === "yes" ? "Copied." : ""}
      </span>
      {copied === "refused" ? (
        <label className="flex w-full flex-col gap-1 text-sm">
          The browser did not allow copying. Mark the text here and copy it.
          <textarea
            readOnly
            rows={8}
            value={text()}
            className="rounded-lg border border-input bg-popover p-2 font-mono text-xs"
          />
        </label>
      ) : null}
    </>
  );
}

// Above the sheet: what it is, for which path, and the way to take it along.
function Above({
  work,
  run,
  receipt,
  decided,
  onPlace,
}: WorkScreenProps & {
  readonly run: RunView;
  readonly receipt: Receipt | null;
  readonly decided: Decided;
}) {
  const paths = work.runs.length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="me-auto text-sm font-semibold text-muted-foreground">Receipt</h2>
      {paths > 1 ? (
        <PathSwitch
          label="Which path this receipt is for"
          runs={work.runs}
          run={run}
          page="receipt"
          onPlace={onPlace}
        />
      ) : null}
      {receipt ? (
        <CopyText
          key={`copy ${run.runId}`}
          text={() => textToCopy(receipt, { run, paths, decided })}
        />
      ) : null}
    </div>
  );
}

// What can be done with the receipt that was just read.
function Below({
  work,
  run,
  receipt,
  isTaken,
  onPlace,
  onTaken,
}: WorkScreenProps & {
  readonly run: RunView;
  readonly receipt: Receipt | null;
  /** A merge was answered here, whether or not the run already says so. */
  readonly isTaken: boolean;
  readonly onTaken: (result: Merged) => void;
}) {
  const paths = work.runs.length;
  const isMerged = isTaken || work.runs.some((one) => one.mergedAt !== null);
  const canTake = !isMerged && (paths > 1 || receipt?.files.length !== 0);
  if (!canTake && paths === 1) return null;
  return (
    <PageButtons>
      {canTake ? <TakePath key={run.runId} run={run} paths={paths} onTaken={onTaken} /> : null}
      {paths > 1 ? (
        <Button onClick={() => onPlace({ page: "compare" })}>Compare the two paths</Button>
      ) : null}
    </PageButtons>
  );
}

// Where the changes went, or why this path can no longer be taken.
function Merging({
  work,
  run,
  result,
}: {
  readonly work: WorkScreenProps["work"];
  readonly run: RunView;
  readonly result: Merged | null;
}) {
  // A merge that was there when the page opened does not take the keyboard.
  const [wasMerged] = useState(() => work.runs.some((one) => one.mergedAt !== null));
  const merged = work.runs.find((one) => one.mergedAt !== null);
  if (result === null && !merged) return null;
  if (merged && merged.runId !== run.runId) {
    return (
      <p className="rounded-xl border bg-background px-4 py-3 text-sm">
        You took {thePath[merged.path]}, so this one can no longer be merged. It stays and can be
        read.
      </p>
    );
  }
  return (
    <div className="pb-4">
      <MergedNote path={run.path} paths={work.runs.length} result={result} takeFocus={!wasMerged} />
    </div>
  );
}

// The title of the work and how its run stands. The dot is amber as long as no command proves it.
function Title({
  title,
  run,
  proved,
}: {
  readonly title: string;
  readonly run: RunView;
  readonly proved: boolean;
}) {
  return (
    <header className="flex flex-col gap-1.5 pb-4">
      <p className="text-[1.4375rem] leading-tight font-bold tracking-[-0.025em] wrap-anywhere">
        {showSentence(title)}
      </p>
      <p className="flex items-baseline gap-2 text-sm font-semibold">
        <span
          aria-hidden
          className={`size-2.25 shrink-0 rounded-full border-2 ${proved ? "border-line-loud" : "border-warning bg-warning"}`}
        />
        <span className="min-w-0 wrap-anywhere">{showSentence(run.now)}</span>
      </p>
      {run.state === "done" || run.state === "ended" ? null : (
        <p className="text-sm text-muted-foreground">
          This run is not over, so the receipt may still change.
        </p>
      )}
    </header>
  );
}

/** The short account at the end of a run, on one sheet, and the way to take it or copy it. */
export function ReceiptPage(props: WorkScreenProps & { readonly run: RunView }) {
  const { work, run } = props;
  const { value: receipt, problem, again } = useReceipt(run);
  // Both are of one run, also when the person goes to the other path and back.
  const [{ result }, changeResult] = useStateFor<{ result: Merged | null }>(run.runId, {
    result: null,
  });
  const [decided, setDecided] = useState<Decided>(new Map());
  const shown = { ...props, receipt };
  const decide = (ids: readonly string[], keep: boolean) =>
    setDecided((before) => new Map([...before, ...ids.map((id) => [id, keep] as const)]));
  return (
    <PageGround>
      <PageColumn narrow>
        <Above {...shown} decided={decided} />
        <article className="flex flex-col rounded-md border bg-card px-4 pt-6.5 pb-5 text-card-foreground shadow-raised @2xl/page:px-8">
          <Title title={work.title} run={run} proved={receipt?.proved.length !== 0} />
          <Merging work={work} run={run} result={result} />
          {problem ? (
            <ProblemNote problem={problem}>
              <Button size="small" onClick={again}>
                Try again
              </Button>
            </ProblemNote>
          ) : receipt === null ? (
            <p role="status" className="text-sm text-muted-foreground">
              Reading the receipt.
            </p>
          ) : (
            <Sections {...{ receipt, run, decided }} onDecided={decide} />
          )}
        </article>
        <Below
          {...shown}
          isTaken={result !== null}
          onTaken={(next) => changeResult({ result: next })}
        />
      </PageColumn>
    </PageGround>
  );
}

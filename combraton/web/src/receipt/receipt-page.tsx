import { showSentence } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { PageColumn, PageGround } from "../parts/page.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useStateFor } from "../use-state-for.ts";
import { PathSwitch } from "../work/path-switch.tsx";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import type { Decided } from "./notes.tsx";
import { CopyText, PlainText, useReceiptText } from "./plain-text.tsx";
import { ReceiptFoot } from "./receipt-foot.tsx";
import { Sections } from "./sections.tsx";
import { MergedNote, type Merged } from "./take-notes.tsx";
import { nothingTyped, type Typed } from "./typed.ts";
import { useReceipt } from "./use-receipt.ts";
import { isOver, thePath } from "./words.ts";

// Above the sheet: which path it is of, the way to take it along, and the way back.
function Above({
  work,
  run,
  text,
  asText,
  onAsText,
  onPlace,
}: WorkScreenProps & {
  readonly run: RunView;
  /** The whole receipt as plain text, or `null` while it is not there. */
  readonly text: (() => string) | null;
  readonly asText: boolean;
  readonly onAsText: (asText: boolean) => void;
}) {
  const paths = work.runs.length;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {paths > 1 ? (
        <PathSwitch
          label="Which path this receipt is for"
          runs={work.runs}
          run={run}
          page="receipt"
          onPlace={onPlace}
        />
      ) : null}
      {text ? (
        <>
          <Button size="small" onClick={() => onAsText(!asText)}>
            {asText ? "Show as page" : "Show as plain text"}
          </Button>
          <CopyText key={`copy ${run.runId}`} text={text} />
        </>
      ) : null}
      <Button size="small" onClick={() => onPlace({ page: "drawing", runId: run.runId })}>
        <DrawingIcon className="size-4" />
        Back to the drawing
      </Button>
    </div>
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
  waits,
}: {
  readonly title: string;
  readonly run: RunView;
  readonly proved: boolean;
  /** Whether its changes can still be merged. */
  readonly waits: boolean;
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
        <span className="min-w-0 wrap-anywhere">
          {showSentence(run.now)}
          {waits ? " Not in your folder yet." : null}
        </span>
      </p>
      {isOver(run) ? null : (
        <p className="text-sm text-muted-foreground">
          This run is not over, so the receipt may still change.
        </p>
      )}
    </header>
  );
}

/** The short account at the end of a run, on one sheet, and the way to take it or copy it. */
export function ReceiptPage(props: WorkScreenProps & { readonly run: RunView }) {
  const { work, place, run } = props;
  // An address without a run means the newest. A path that begins meanwhile does not change the page.
  const [first] = useState(run.runId);
  const read = place.runId === null ? work.runs.find(({ runId }) => runId === first) : run;
  return <Sheet {...props} run={read ?? run} />;
}

// What stands on the sheet: the parts of the receipt, or its text, or why neither is there.
function Account({
  run,
  answered: { value: receipt, problem, again },
  text,
  decided,
  onDecided,
  onPlace,
}: Pick<WorkScreenProps, "onPlace"> & {
  readonly run: RunView;
  readonly answered: ReturnType<typeof useReceipt>;
  /** `null` when the parts are asked for. */
  readonly text: (() => string) | null;
  readonly decided: Decided;
  readonly onDecided: (memoryIds: readonly string[], keep: boolean) => void;
}) {
  if (problem) {
    return (
      <ProblemNote problem={problem}>
        <Button size="small" onClick={again}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  if (receipt === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Reading the receipt.
      </p>
    );
  }
  if (text) return <PlainText text={text()} />;
  return <Sections {...{ receipt, run, decided, onDecided, onPlace }} />;
}

function Sheet(props: WorkScreenProps & { readonly run: RunView }) {
  const { work, run, onPlace } = props;
  const answered = useReceipt(run);
  const receipt = answered.value;
  // Both are of one run, also when the person goes to the other path and back.
  const [{ result }, changeResult] = useStateFor<{ result: Merged | null }>(run.runId, {
    result: null,
  });
  const [typed, changeTyped] = useStateFor<Typed>(run.runId, nothingTyped);
  const [decided, setDecided] = useState<Decided>(new Map());
  const [asText, setAsText] = useState(false);
  const isMerged = result !== null || work.runs.some(({ mergedAt }) => mergedAt !== null);
  const waits = isOver(run) && !isMerged && (receipt?.files.length ?? 0) > 0;
  const text = useReceiptText(receipt, { run, paths: work.runs.length, decided });
  const decide = (ids: readonly string[], keep: boolean) =>
    setDecided((before) => new Map([...before, ...ids.map((id) => [id, keep] as const)]));
  return (
    <PageGround>
      <PageColumn narrow>
        <Above {...props} {...{ text, asText }} onAsText={setAsText} />
        <article className="flex flex-col rounded-md border bg-card px-4 pt-6.5 pb-5 text-card-foreground shadow-raised @2xl/page:px-8">
          <Title {...{ run, waits }} title={work.title} proved={receipt?.proved.length !== 0} />
          <Merging work={work} run={run} result={result} />
          <Account
            {...{ run, answered, decided, onPlace }}
            text={asText ? text : null}
            onDecided={decide}
          />
        </article>
        <ReceiptFoot
          {...props}
          receipt={receipt}
          isTaken={result !== null}
          typed={typed}
          onTyped={changeTyped}
          onTaken={(next) => changeResult({ result: next })}
        />
      </PageColumn>
    </PageGround>
  );
}

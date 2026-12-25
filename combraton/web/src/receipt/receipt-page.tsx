import { showSentence } from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { BranchButton, canBranch } from "../compare/branch-button.tsx";
import { showNewPath } from "../drawing/new-path.tsx";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { PageButtons, PageColumn, PageGround } from "../parts/page.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { PublishButtons } from "../publish/publish-buttons.tsx";
import { useStateFor } from "../use-state-for.ts";
import { PathSwitch } from "../work/path-switch.tsx";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { textToCopy } from "./account.ts";
import type { Decided } from "./notes.tsx";
import { Sections } from "./sections.tsx";
import { MergedNote, type Merged } from "./take-notes.tsx";
import { TakePath } from "./take-path.tsx";
import { nothingTyped, type Typed } from "./typed.ts";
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
        Copy text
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

// The same words that "Copy text" copies. The keyboard can stop here and scroll it.
function PlainText({ text }: { readonly text: string }) {
  return (
    <pre
      tabIndex={0}
      aria-label="The receipt as plain text"
      className="border-t pt-3.5 font-mono text-xs leading-[1.6] wrap-anywhere whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {text}
    </pre>
  );
}

// Above the sheet: which path it is of, and the way to take it along.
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
    </div>
  );
}

// What can be done with the receipt that was just read.
function Below({
  work,
  run,
  receipt,
  isTaken,
  typed,
  onTyped,
  onPlace,
  onTaken,
}: WorkScreenProps & {
  readonly run: RunView;
  readonly receipt: Receipt | null;
  /** A merge was answered here, whether or not the run already says so. */
  readonly isTaken: boolean;
  /** What the person typed in the questions behind these buttons. */
  readonly typed: Typed;
  readonly onTyped: (change: Partial<Typed>) => void;
  readonly onTaken: (result: Merged) => void;
}) {
  const paths = work.runs.length;
  const isMerged = isTaken || work.runs.some((one) => one.mergedAt !== null);
  const canTake = !isMerged && (paths > 1 || receipt?.files.length !== 0);
  const canPublish = receipt !== null && receipt.files.length > 0 && !run.folderRemoved;
  const canStart = paths === 1 && !isMerged && canBranch(run);
  if (!canTake && !canPublish && !canStart && paths === 1) return null;
  return (
    <PageButtons>
      {canTake ? <TakePath key={run.runId} run={run} paths={paths} onTaken={onTaken} /> : null}
      {canPublish ? (
        <PublishButtons key={`publish ${run.runId}`} {...{ work, run, receipt, typed, onTyped }} />
      ) : null}
      <BranchButton
        {...{ run, canStart }}
        onCompare={paths > 1 ? () => onPlace({ page: "compare" }) : null}
        chosen={typed.branch}
        onChosen={(branch) => onTyped({ branch })}
        onStarted={showNewPath(onPlace)}
      />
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
  const { work, place, run } = props;
  // An address without a run means the newest. A path that begins meanwhile does not change the page.
  const [first] = useState(run.runId);
  const read = place.runId === null ? work.runs.find(({ runId }) => runId === first) : run;
  return <Sheet {...props} run={read ?? run} />;
}

function Sheet(props: WorkScreenProps & { readonly run: RunView }) {
  const { work, run } = props;
  const { value: receipt, problem, again } = useReceipt(run);
  // Both are of one run, also when the person goes to the other path and back.
  const [{ result }, changeResult] = useStateFor<{ result: Merged | null }>(run.runId, {
    result: null,
  });
  const [typed, changeTyped] = useStateFor<Typed>(run.runId, nothingTyped);
  const [decided, setDecided] = useState<Decided>(new Map());
  const [asText, setAsText] = useState(false);
  const paths = work.runs.length;
  const text = receipt ? () => textToCopy(receipt, { run, paths, decided }) : null;
  const decide = (ids: readonly string[], keep: boolean) =>
    setDecided((before) => new Map([...before, ...ids.map((id) => [id, keep] as const)]));
  return (
    <PageGround>
      <PageColumn narrow>
        <Above {...props} {...{ text, asText }} onAsText={setAsText} />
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
          ) : asText ? (
            <PlainText text={textToCopy(receipt, { run, paths, decided })} />
          ) : (
            <Sections {...{ receipt, run, decided }} onDecided={decide} />
          )}
        </article>
        <Below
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

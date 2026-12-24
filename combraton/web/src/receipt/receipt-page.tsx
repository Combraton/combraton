import { showSentence } from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Choice } from "../parts/choice.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useStateFor } from "../use-state-for.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { textToCopy } from "./account.ts";
import type { Decided } from "./notes.tsx";
import { Sections } from "./sections.tsx";
import { MergedNote, type Merged } from "./take-notes.tsx";
import { TakePath } from "./take-path.tsx";
import { useReceipt } from "./use-receipt.ts";
import { pathNames, thePath } from "./words.ts";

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

function Toolbar({
  work,
  run,
  receipt,
  decided,
  isTaken,
  onPlace,
  onTaken,
}: WorkScreenProps & {
  readonly run: RunView;
  readonly receipt: Receipt | null;
  /** A merge was answered here, whether or not the run already says so. */
  readonly isTaken: boolean;
  readonly decided: Decided;
  readonly onTaken: (result: Merged) => void;
}) {
  const paths = work.runs.length;
  const isMerged = isTaken || work.runs.some((one) => one.mergedAt !== null);
  return (
    <div className="flex flex-wrap items-start gap-2">
      <h2 className="mr-auto text-lg font-semibold">Receipt</h2>
      {paths > 1 ? (
        <Choice
          label="Which path this receipt is for"
          value={run.path}
          options={work.runs.map(({ path }) => ({ value: path, label: pathNames[path] }))}
          onChange={(path) => {
            const other = work.runs.find((one) => one.path === path);
            if (other) onPlace({ page: "receipt", runId: other.runId });
          }}
        />
      ) : null}
      {receipt ? (
        <CopyText
          key={`copy ${run.runId}`}
          text={() => textToCopy(receipt, { run, paths, decided })}
        />
      ) : null}
      {paths > 1 ? (
        <Button size="small" onClick={() => onPlace({ page: "compare" })}>
          Compare the two paths
        </Button>
      ) : null}
      {isMerged || (paths === 1 && receipt?.files.length === 0) ? null : (
        <TakePath key={run.runId} run={run} paths={paths} onTaken={onTaken} />
      )}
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
      <p className="rounded-xl border bg-card px-4 py-3 text-sm">
        You took {thePath[merged.path]}, so this one can no longer be merged. It stays and can be
        read.
      </p>
    );
  }
  return (
    <MergedNote path={run.path} paths={work.runs.length} result={result} takeFocus={!wasMerged} />
  );
}

/** The short account at the end of a run, on one page, and the way to take it or copy it. */
export function ReceiptPage(props: WorkScreenProps & { readonly run: RunView }) {
  const { work, run } = props;
  const { value: receipt, problem, again } = useReceipt(run);
  // Both are of one run, also when the person goes to the other path and back.
  const [{ result }, changeResult] = useStateFor<{ result: Merged | null }>(run.runId, {
    result: null,
  });
  const [decided, setDecided] = useState<Decided>(new Map());
  return (
    <div className="scrollbar-gutter-both @container min-h-0 flex-1 overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 p-5">
        <Toolbar
          {...props}
          receipt={receipt}
          decided={decided}
          isTaken={result !== null}
          onTaken={(next) => changeResult({ result: next })}
        />
        <p className="text-base font-medium">{showSentence(run.now)}</p>
        {run.state === "done" || run.state === "ended" ? null : (
          <p className="text-sm text-muted-foreground">
            This run is not over, so the receipt may still change.
          </p>
        )}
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
          <Sections
            receipt={receipt}
            run={run}
            decided={decided}
            onDecided={(ids, keep) =>
              setDecided((before) => new Map([...before, ...ids.map((id) => [id, keep] as const)]))
            }
          />
        )}
      </div>
    </div>
  );
}

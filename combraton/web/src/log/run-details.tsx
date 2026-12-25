// The small card beside a wide log: where the run works, and how much it changed.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { FileDiffIcon, FolderIcon } from "lucide-react";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { newsOf } from "../receipt/words.ts";
import { useAnswer } from "../use-answer.ts";
import { LinesChanged } from "./how-it-ended.tsx";
import { countLines } from "./patch-lines.ts";

const row = "flex w-full items-center gap-2.5 px-2.25 py-1.5 text-start";

function ChangesRow({
  run,
  counted,
  onPlace,
}: {
  readonly run: RunView;
  /** `null` while nobody has counted. */
  readonly counted: ReturnType<typeof countLines> | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { runId } = run;
  return (
    <button
      type="button"
      onClick={() => onPlace(run.endedAt === null ? { runId } : { page: "receipt", runId })}
      className={`${row} cursor-pointer rounded-lg border-t outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring`}
    >
      <FileDiffIcon aria-hidden className="size-3.75 shrink-0 text-muted-foreground" />
      <span className="flex-1">{counted?.files === 0 ? "No changes" : "Changes"}</span>
      {counted !== null && counted.files > 0 ? <LinesChanged {...counted} /> : null}
      <span className="sr-only">
        {run.endedAt === null ? "Back to the drawing" : "In the receipt"}
      </span>
    </button>
  );
}

// What a merge would do is the difference of the whole run. After it there is none any more.
function Counted(props: Omit<Parameters<typeof ChangesRow>[0], "counted">) {
  const { toMerge } = useCalls();
  const { runId } = props.run;
  const ask = useCallback(() => toMerge({ runId }), [toMerge, runId]);
  const { value } = useAnswer(ask, newsOf(props.run));
  return <ChangesRow {...props} counted={value && countLines(value.files)} />;
}

/** Shown only where the page has room beside the lines. */
export function RunDetails({
  work,
  run,
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { projectName } = useHost();
  const isOpen = work.runs.every(({ mergedAt }) => mergedAt === null) && !run.folderRemoved;
  const place = run.folderRemoved
    ? "Its folder was removed"
    : `A copy of ${projectName(work.projectId)}`;
  return (
    <aside
      aria-label="Where this run works"
      className="absolute end-3.5 top-3.5 z-10 w-56 rounded-[0.875rem] border bg-card p-1.25 text-[0.8125rem] shadow-card @max-[56.25rem]:hidden"
    >
      <p className={row}>
        <FolderIcon aria-hidden className="size-3.75 shrink-0 text-muted-foreground" />
        <span className="min-w-0 wrap-anywhere">{place}</span>
      </p>
      {run.endedAt !== null && isOpen ? (
        <Counted run={run} onPlace={onPlace} />
      ) : (
        <ChangesRow run={run} onPlace={onPlace} counted={null} />
      )}
    </aside>
  );
}

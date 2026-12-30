// What stands around an old run: the line that says so on every page of it, the ways to the runs before
// and after it, and what is there until it has come.
import type { RunView } from "@combraton/drawing/views";
import { ChevronLeftIcon, ChevronRightIcon, HistoryIcon } from "lucide-react";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { type AllRuns, isOldRun, listedRun, newestName, useAllRuns } from "./all-runs.ts";
import { runName, whenWords } from "./run-list-words.ts";
import type { ShownWork } from "./use-shown-work.ts";

type OnPlace = (place: Partial<WorkPlace>) => void;

// "Go to run 5, at work". Of two paths, one can still go on.
function toNewest(all: AllRuns): string {
  const open = all.now?.runs.find(({ endedAt }) => endedAt === null);
  const name = `Go to ${newestName(all)}`;
  if (open === undefined) return name;
  if (open.requests.length > 0) return `${name}, it needs you`;
  return `${name}, ${open.pause === null ? "at work" : "paused"}`;
}

/** The line under the header, on every page of an old run. */
export function OldRunLine({
  runId,
  onPlace,
}: {
  readonly runId: string;
  readonly onPlace: OnPlace;
}) {
  const all = useAllRuns();
  const now = useNow(true, 60_000);
  const run = listedRun(all.list, runId);
  const path = run?.paths.find((one) => one.runId === runId);
  if (run === undefined || path === undefined) return null;
  return (
    <section
      aria-label="An old run"
      className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 bg-foreground py-1.5 ps-4.5 pe-3.5 text-[0.84375rem] text-background"
    >
      <HistoryIcon aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 flex-[1_1_14rem] wrap-anywhere">
        <strong className="font-bold">
          You are looking at an old run: {runName(run, path).toLowerCase()}.
        </strong>{" "}
        {whenWords(path.startedAt, now)}. Its drawing cannot be changed.
      </p>
      <button
        type="button"
        onClick={() => onPlace({ runId: null })}
        className="min-h-7.5 cursor-pointer rounded-lg border border-current px-3 py-1 font-semibold outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-foreground"
      >
        {toNewest(all)}
      </button>
    </section>
  );
}

/** Stands where an old run will be, or says why it does not come. */
export function OldRunWaits({
  waits,
  onPlace,
}: {
  readonly waits: NonNullable<ShownWork["waits"]>;
  readonly onPlace: OnPlace;
}) {
  const { refresh } = useAllRuns();
  if (waits === "looking") {
    return (
      <div role="status" className="flex flex-1">
        <EmptyPlace>Looking at this run…</EmptyPlace>
      </div>
    );
  }
  return (
    <div className="m-auto w-full max-w-140 p-4">
      <ProblemNote problem={waits}>
        <Button size="small" onClick={refresh}>
          Try again
        </Button>
        <Button size="small" onClick={() => onPlace({ runId: null })}>
          Go to the newest run
        </Button>
      </ProblemNote>
    </div>
  );
}

/** In the bar of an old run: the ways to the run before it and to the one after it. */
export function RunsBeside({ run, onPlace }: { readonly run: RunView; readonly onPlace: OnPlace }) {
  const all = useAllRuns();
  const { list } = all;
  if (list === null || !isOldRun(all, run.runId)) return null;
  const at = list.findIndex(({ paths }) => paths.some(({ runId }) => runId === run.runId));
  const [older, newer] = [list[at + 1], list[at - 1]];
  const goTo = ({ paths }: (typeof list)[number]) => {
    const last = paths.at(-1);
    onPlace(last === undefined || last.endedAt === null ? { runId: null } : { runId: last.runId });
  };
  return (
    <>
      {older ? (
        <Button onClick={() => goTo(older)}>
          <ChevronLeftIcon aria-hidden />
          Run {older.number}
        </Button>
      ) : null}
      {newer ? (
        <Button onClick={() => goTo(newer)}>
          Run {newer.number}
          <ChevronRightIcon aria-hidden />
        </Button>
      ) : null}
    </>
  );
}

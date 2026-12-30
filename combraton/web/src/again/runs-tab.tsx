// The tab "Runs": every run of this work, how each began, what came of it, and whether it is in the
// person's folder. Pressing one opens it with its own drawing, result, files and receipt.
import { showSentence } from "@combraton/drawing";
import type { PathInList, RunInList, RunView, WorkView } from "@combraton/drawing/views";
import { ChevronRightIcon, RefreshCwIcon } from "lucide-react";
import { type ReactNode, useEffect } from "react";

import { useCommandsToRead } from "../bars/commands-to-read.tsx";
import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { StateWord, stepDot } from "../parts/state-word.tsx";
import { useNow } from "../parts/use-now.ts";
import { counted } from "../receipt/words.ts";
import { useAllRuns } from "./all-runs.ts";
import { folderWords, runLook, runName, startedWords, whenWords } from "./run-list-words.ts";

/** The number of runs behind the name of the tab. */
export function RunsCount() {
  const count = useAllRuns().list?.length ?? 0;
  if (count === 0) return null;
  return (
    <span className="text-xs font-medium text-muted-foreground tabular-nums">
      <span aria-hidden>{count}</span>
      <span className="sr-only">, {counted(count, "run")}</span>
    </span>
  );
}

// A step by its name, as a run on the page or the drawing of now has it. Older drawings are not here.
const namesIn =
  ({ workflow, runs }: WorkView) =>
  (stepId: string): string | null =>
    [...runs.map((run) => run.workflow), workflow]
      .flatMap((one) => one?.steps ?? [])
      .find(({ id }) => id === stepId)?.name ?? null;

interface RowProps {
  readonly run: RunInList;
  readonly path: PathInList;
  /** The same run as the page follows it, when it is one of now. */
  readonly live: RunView | undefined;
  readonly nameOf: (stepId: string) => string | null;
  /** It is the one on the screen. */
  readonly isShown: boolean;
  readonly now: number;
  readonly onOpen: () => void;
}

function Row({ run, path, live, nameOf, isShown, now, onOpen }: RowProps) {
  // The list is asked for now and then, and the page follows a run at work all the time.
  const state = live?.state ?? path.state;
  const look = runLook({ ...path, state }, live);
  const line = live !== undefined && live.endedAt === null ? live.now : path.line;
  const facts = [startedWords(run, nameOf), folderWords(path, now)].filter((one) => one !== null);
  return (
    <li className="border-b">
      <button
        type="button"
        aria-current={isShown ? "true" : undefined}
        onClick={onOpen}
        className="group flex w-full cursor-pointer gap-2.75 px-4.5 py-3 text-start text-[0.8125rem] leading-4.75 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current]:bg-card"
      >
        <span
          aria-hidden
          data-sign
          className={`mt-1.25 size-2.25 shrink-0 ${stepDot(look.tone)}`}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <strong className="text-sm font-bold">{runName(run, path)}</strong>{" "}
            <StateWord {...look} dot={false} />{" "}
            <time dateTime={path.startedAt} className="ms-auto text-muted-foreground">
              {whenWords(path.startedAt, now)}
            </time>
          </span>{" "}
          <span className="line-clamp-3">{showSentence(line)}</span>{" "}
          <span className="text-xs text-muted-foreground">{facts.join(" · ")}</span>
        </span>
        <ChevronRightIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 self-center text-muted-foreground"
        />
      </button>
    </li>
  );
}

// Before the first run. The way to the commands is the same as in the bar of the draft.
function NoRun() {
  const { count, show } = useCommandsToRead();
  return (
    <div className="m-auto flex w-full max-w-125 flex-col items-start gap-2 px-6 py-10">
      <RefreshCwIcon aria-hidden className="size-6 text-muted-foreground" />
      <h3 className="mt-1 text-base font-bold">This work has not run yet</h3>
      <p className="text-sm text-soft">
        Each run will stand here, with when it began, its result, and whether it is in your folder.
      </p>
      {count === 0 ? null : (
        <Button className="mt-1.5" onClick={show}>
          Read the {counted(count, "command")} before you run
        </Button>
      )}
    </div>
  );
}

const Quiet = ({ children }: { readonly children: ReactNode }) => (
  <p role="status" className="px-4.5 py-3 text-[0.8125rem] text-muted-foreground">
    {children}
  </p>
);

/** The list, the newest run first. It is asked for again each time the tab opens. */
export function RunsTab({ work, run, onPlace }: WholeTabProps) {
  const { list, problem, now: ofNow, refresh } = useAllRuns();
  const now = useNow(true, 60_000);
  const latest = ofNow ?? work;
  const hasRun = latest.runs.length > 0;
  useEffect(() => {
    if (hasRun) refresh();
  }, [hasRun, refresh]);
  if (!hasRun) return <NoRun />;
  const nameOf = namesIn(latest);
  const liveOf = (runId: string) => latest.runs.find((one) => one.runId === runId);
  // One at work opens as the page of now, which goes on with the next run.
  const open = ({ runId, endedAt }: PathInList) =>
    onPlace(endedAt === null ? { runId: null } : { runId, whole: "result" });
  return (
    <div className="flex flex-col">
      <p className="border-b px-4.5 py-3 text-[0.8125rem] text-muted-foreground">
        Each run has its own copy of the folder, its own result and its own receipt. Only one run
        can work at a time.
      </p>
      {problem === null ? null : (
        <div className="px-4.5 py-3">
          <ProblemNote problem={problem}>
            <Button size="small" onClick={refresh}>
              Try again
            </Button>
          </ProblemNote>
        </div>
      )}
      {list === null && problem === null ? <Quiet>Looking for all runs…</Quiet> : null}
      <ul aria-label="All runs">
        {list?.flatMap((one) =>
          one.paths.map((path) => (
            <Row
              key={path.runId}
              run={one}
              {...{ path, nameOf, now }}
              live={liveOf(path.runId)}
              isShown={path.runId === run?.runId}
              onOpen={() => open(path)}
            />
          )),
        )}
      </ul>
    </div>
  );
}

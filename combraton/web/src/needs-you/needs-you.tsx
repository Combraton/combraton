import type {
  CallError,
  OpenRequest,
  RunView,
  ScheduleView,
  WorkView,
} from "@combraton/drawing/views";
import { useEffect, useLayoutEffect, useRef } from "react";

import { drawnPaths } from "../drawing/two-paths.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { originWords } from "../schedule/last-times.ts";
import { shownRows } from "../sidebar/rows.ts";
import { notHereYet, useAllWork } from "../use-all-work.ts";
import { shownRun, stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { askFrame, AskTag } from "./answer-buttons.tsx";
import { answering } from "./answer-key.ts";
import { Answered, NothingWaits } from "./answered.tsx";
import { RequestButtons } from "./request.tsx";
import { Follow, useWaiting, type Waiting } from "./waiting.tsx";

// The keys work at once, without a click first: the first request that is there on opening gets
// the keyboard, and again when the person turns to the other path. One that comes later never
// takes it. `runId` is the run that the page names, if it names one.
function useKeyboardOnOpen(runs: readonly RunView[], runId: string | null, nothingWaits: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const turned = useRef<string | null>(undefined);
  const placed = useRef<string | null>(undefined);
  useEffect(() => {
    const box = list.current;
    if (box === null) return;
    // A second run of this effect, as React does while the app is developed, must not take the
    // keyboard back from the request that has it.
    const isAgain = turned.current === runId && box.contains(document.activeElement);
    turned.current = runId;
    if (!isAgain) box.focus();
  }, [list, runId]);
  useEffect(() => {
    const box = list.current;
    if (placed.current === runId || box === null) return;
    // A request of the other path must not get the keyboard instead.
    const isOnlyOwn = runId !== null && runs.length > 1;
    const from = isOnlyOwn ? `[data-run="${CSS.escape(runId)}"] ` : "";
    const first = box.querySelector<HTMLElement>(`${from}[data-request]`);
    if (first !== null && document.activeElement === box) first.focus();
    if (first !== null || isOnlyOwn || nothingWaits) placed.current = runId;
  });
  return list;
}

const tags: Readonly<Record<OpenRequest["kind"], string>> = {
  permission: "Permission",
  question: "Question",
  agentQuestion: "Question",
};

// The person was not there when the schedule began this run, so the question says it.
function Origin({
  runs,
  schedule,
}: {
  readonly runs: readonly RunView[];
  readonly schedule: ScheduleView;
}) {
  const now = useNow(true, 60_000);
  const ids = runs.map(({ runId }) => runId);
  const words = originWords(schedule, ids, now);
  return words === null ? null : (
    <p className="text-[0.8125rem] leading-4.75 text-muted-foreground">{words}</p>
  );
}

// One request: where it comes from, what is asked, and the buttons.
function Asked({
  waiting: { work, run, request },
  onOpenStep,
}: {
  readonly waiting: Waiting;
  readonly onOpenStep: (stepId: string) => void;
}) {
  const { projectName } = useHost();
  const step = run.workflow.steps.find(({ id }) => id === request.stepId);
  const project = projectName(work.projectId);
  // Two paths can ask the same at the same step.
  const path = work.runs.length > 1 ? drawnPaths[run.path] : undefined;
  const name = stepName(run.workflow, request.stepId);
  return (
    <li data-run={run.runId}>
      <p className="mb-1.5 text-xs wrap-anywhere text-muted-foreground">
        {project === "" ? work.title : `${project} · ${work.title}`}
      </p>
      <div className={`flex flex-col gap-3 px-3 pt-3 pb-3.5 ${askFrame}`}>
        <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
          <AskTag>{tags[request.kind]}</AskTag>
          {path ? <b className="font-semibold text-foreground">{path}</b> : null}
          <button
            type="button"
            className="cursor-pointer rounded-sm text-left font-semibold text-foreground underline decoration-input underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={path && `${path}. ${name}`}
            onClick={() => onOpenStep(request.stepId)}
          >
            {name}
          </button>
          {step && "agent" in step ? agentNames[step.agent] : null}
        </p>
        {work.schedule ? <Origin runs={work.runs} schedule={work.schedule} /> : null}
        <RequestButtons run={run} request={request} path={path} titled onOpenChat={onOpenStep} />
      </div>
    </li>
  );
}

// To the step that asks, on this page when it is of the work here.
function useOpenStep(work: WorkView | null, onPlace: (place: Partial<WorkPlace>) => void) {
  const { openWork } = useHost();
  return ({ work: from, run }: Waiting, stepId: string) => {
    if (from.workId === work?.workId) onPlace({ runId: run.runId, stepId });
    else openWork(from.workId, { runId: run.runId, stepId });
  };
}

// What is wrong while the list has no news. The keyboard stays in the list when the button goes,
// after a press and also when the connection comes back by itself.
function ListProblem({
  problem,
  again,
}: {
  readonly problem: CallError;
  readonly again: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current;
    return () => {
      if (own?.contains(document.activeElement))
        own.closest<HTMLElement>("[data-answers]")?.focus();
    };
  }, []);
  return (
    <ProblemNote problem={problem}>
      <Button size="small" ref={button} onClick={again}>
        Try again
      </Button>
    </ProblemNote>
  );
}

// The line below the title says that this is all only while that is known.
function About({ isKnown, nothing }: { readonly isKnown: boolean; readonly nothing: boolean }) {
  if (!isKnown) return <p>Loading…</p>;
  return <p>{nothing ? "Nothing is waiting." : "Everything waiting for you, in all projects."}</p>;
}

// The other work in which something waits.
const othersThatWait = (rows: Parameters<typeof shownRows>[0], workId: string | null) =>
  shownRows(rows)
    .filter((row) => row.requests > 0 && row.workId !== workId)
    .map((row) => row.workId);

// All that waits, and whether that is all. `again` asks for the list and for each work that failed.
function useEverything(work: WorkView | null, runId: string | null) {
  const all = useAllWork();
  const rows = all.state;
  const others = othersThatWait(rows, work?.workId ?? null);
  const shownId = work && (shownRun(work, runId)?.runId ?? null);
  const { waiting, isWhole, broken, onWork } = useWaiting(work, others, shownId);
  const problem = all.problem ?? broken[0]?.problem ?? null;
  const isKnown = problem === null && rows !== notHereYet && !all.isAskedAgain && isWhole;
  const again = () => {
    if (all.problem) all.again();
    for (const one of broken) one.again();
  };
  const nothing = isKnown && waiting.length === 0 && others.length === 0;
  return {
    others,
    waiting,
    onWork,
    isKnown,
    nothing,
    isEmpty: nothing && rows.length > 0,
    problem,
    again,
  };
}

/**
 * Every open question and permission, of the path on the page first, then of this work and of all
 * other work, with the answers. The keys 1 to 9 answer only the one that has the keyboard. `work` is
 * `null` over a chat that belongs to none, and `runId` is the run that the page names.
 */
export function NeedsYou({
  work,
  runId,
  onPlace,
  onClose,
}: {
  readonly work: WorkView | null;
  readonly runId: string | null;
  /** Goes to the step that asks. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  const openStep = useOpenStep(work, onPlace);
  const runs = work?.runs ?? [];
  const all = useEverything(work, runId);
  const { others, waiting, onWork, isKnown, nothing, problem } = all;
  const list = useKeyboardOnOpen(runs, runId, all.isEmpty);
  return (
    <SidePanel
      isNarrow
      title="Needs you"
      about={problem ? null : <About {...{ isKnown, nothing }} />}
      onClose={onClose}
    >
      <div
        ref={list}
        tabIndex={-1}
        {...answering("list")}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto px-4 pt-3 pb-5 outline-none"
      >
        {problem ? <ListProblem problem={problem} again={all.again} /> : null}
        <ul className="flex flex-col gap-4 empty:hidden">
          {waiting.map((one) => (
            <Asked key={one.key} waiting={one} onOpenStep={(stepId) => openStep(one, stepId)} />
          ))}
        </ul>
        {others.map((workId) => (
          <Follow key={workId} workId={workId} onWork={onWork} />
        ))}
        {nothing ? <NothingWaits runs={runs} /> : null}
        <Answered runs={runs} />
      </div>
    </SidePanel>
  );
}

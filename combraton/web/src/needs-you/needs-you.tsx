import type { OpenRequest, RunView, WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import { drawnPaths } from "../drawing/two-paths.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { shownRows } from "../sidebar/rows.ts";
import { useAllWork } from "../use-all-work.ts";
import { shownRun, stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { answering } from "./answer-key.ts";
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
      <div className="flex flex-col gap-3 rounded-xl border border-warning bg-card px-3 pt-3 pb-3.5">
        <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
          <span className="rounded-full border border-warning bg-warning/8 px-2 text-xs leading-5 font-semibold text-warning-foreground">
            {tags[request.kind]}
          </span>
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
        <RequestButtons
          runId={run.runId}
          request={request}
          path={path}
          titled
          onOpenChat={onOpenStep}
        />
      </div>
    </li>
  );
}

// What the person has answered in this work, so that they can look it up again.
function Answered({ runs }: { readonly runs: readonly RunView[] }) {
  const answers = runs.flatMap(({ runId, workflow, steps }) =>
    steps.flatMap(({ stepId, state, reused, line }) => {
      const step = workflow.steps.find(({ id }) => id === stepId);
      if (step?.kind !== "question" || state !== "done" || reused) return [];
      return [{ key: `${runId} ${stepId}`, question: step.question, line }];
    }),
  );
  if (answers.length === 0) return null;
  return (
    <section className="text-[0.8125rem]">
      <h3 className="pb-2 font-bold text-muted-foreground">Answered in this work</h3>
      <ul>
        {answers.map(({ key, question, line }) => (
          <li key={key} className="border-t py-2.5 wrap-anywhere">
            <p>{question}</p>
            <p className="font-bold">{line}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const allWaits = "Everything waiting for you, in all projects.";

// The other work in which something waits.
const othersThatWait = (rows: Parameters<typeof shownRows>[0], workId: string | null) =>
  shownRows(rows)
    .filter((row) => row.requests > 0 && row.workId !== workId)
    .map((row) => row.workId);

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
  const { openWork } = useHost();
  const rows = useAllWork().state;
  const others = othersThatWait(rows, work?.workId ?? null);
  const shownId = work && (shownRun(work, runId)?.runId ?? null);
  const { waiting, onWork } = useWaiting(work, others, shownId);
  const nothing = waiting.length === 0 && others.length === 0;
  const list = useKeyboardOnOpen(work?.runs ?? [], runId, nothing && rows.length > 0);
  const openStep = ({ work: from, run }: Waiting, stepId: string) => {
    if (from.workId === work?.workId) onPlace({ runId: run.runId, stepId });
    else openWork(from.workId, { runId: run.runId, stepId });
  };
  return (
    <SidePanel
      isNarrow
      title="Needs you"
      about={<p>{nothing ? "Nothing is waiting." : allWaits}</p>}
      onClose={onClose}
    >
      <div
        ref={list}
        tabIndex={-1}
        {...answering("list")}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto px-4 pt-3 pb-5 outline-none"
      >
        <ul className="flex flex-col gap-4 empty:hidden">
          {waiting.map((one) => (
            <Asked key={one.key} waiting={one} onOpenStep={(stepId) => openStep(one, stepId)} />
          ))}
        </ul>
        {others.map((workId) => (
          <Follow key={workId} workId={workId} onWork={onWork} />
        ))}
        <Answered runs={work?.runs ?? []} />
      </div>
    </SidePanel>
  );
}

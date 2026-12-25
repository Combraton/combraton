import type { OpenRequest, WorkView } from "@combraton/drawing/views";
import { type RefObject, useEffect, useRef } from "react";

import { useHost, type WorkPlace } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { shownRows } from "../sidebar/rows.ts";
import { useAllWork } from "../use-all-work.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { answering } from "./answer-key.ts";
import { RequestButtons } from "./request.tsx";
import { Follow, useWaiting, type Waiting } from "./waiting.tsx";

// The keys work at once, without a click first: the first request that is there on opening gets
// the keyboard. One that comes later never takes it.
function useKeyboardOnOpen(list: RefObject<HTMLDivElement | null>, nothingWaits: boolean) {
  const placed = useRef(false);
  useEffect(() => {
    // A second run of this effect, as React does while the app is developed, must not take the
    // keyboard back from the request that has it.
    const box = list.current;
    if (box !== null && !box.contains(document.activeElement)) box.focus();
  }, [list]);
  useEffect(() => {
    const box = list.current;
    if (placed.current || box === null) return;
    const first = box.querySelector<HTMLElement>("[data-request]");
    if (first !== null && document.activeElement === box) first.focus();
    placed.current = first !== null || nothingWaits;
  });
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
  return (
    <li>
      <p className="mb-1.5 text-xs wrap-anywhere text-muted-foreground">
        {project === "" ? work.title : `${project} · ${work.title}`}
      </p>
      <div className="flex flex-col gap-2 rounded-xl border border-warning bg-card px-3 pt-3 pb-3.5">
        <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
          <span className="rounded-full border border-warning bg-warning/8 px-2 text-xs leading-5 font-semibold text-warning-foreground">
            {tags[request.kind]}
          </span>
          <button
            type="button"
            className="cursor-pointer rounded-sm text-left font-semibold text-foreground underline decoration-input underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onOpenStep(request.stepId)}
          >
            {stepName(run.workflow, request.stepId)}
          </button>
          {step && "agent" in step ? agentNames[step.agent] : null}
        </p>
        <RequestButtons runId={run.runId} request={request} titled onOpenChat={onOpenStep} />
      </div>
    </li>
  );
}

// What the person has answered in this work, so that they can look it up again.
function Answered({ work }: { readonly work: WorkView }) {
  const answers = work.runs.flatMap(({ runId, workflow, steps }) =>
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

/**
 * Every open question and permission, of this work first and then of all other work, with the
 * answers. The keys 1 to 9 answer only the one that has the keyboard.
 */
export function NeedsYou({
  work,
  onPlace,
  onClose,
}: {
  readonly work: WorkView;
  /** Goes to the step that asks. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  const { openWork } = useHost();
  const { state: rows } = useAllWork();
  const others = shownRows(rows)
    .filter((row) => row.requests > 0 && row.workId !== work.workId)
    .map((row) => row.workId);
  const { waiting, onWork } = useWaiting(work, others);
  const nothing = waiting.length === 0 && others.length === 0;
  const list = useRef<HTMLDivElement>(null);
  useKeyboardOnOpen(list, nothing && rows.length > 0);
  const openStep = ({ work: from, run }: Waiting, stepId: string) => {
    if (from.workId === work.workId) onPlace({ runId: run.runId, stepId });
    else openWork(from.workId, { runId: run.runId, stepId });
  };
  return (
    <SidePanel
      title="Needs you"
      about={
        <p>{nothing ? "Nothing is waiting." : "Everything waiting for you, in all projects."}</p>
      }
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
        <Answered work={work} />
      </div>
    </SidePanel>
  );
}

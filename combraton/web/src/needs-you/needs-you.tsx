import type { WorkView } from "@combraton/drawing/views";
import { type RefObject, useEffect, useRef } from "react";

import { drawnPaths } from "../drawing/two-paths.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { shownRows } from "../sidebar/rows.ts";
import { useAllWork } from "../use-all-work.ts";
import { shownRun, stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { answering } from "./answer-key.ts";
import { RequestButtons } from "./request.tsx";
import { Follow, useWaiting, type Waiting } from "./waiting.tsx";

/** Whose request gets the keyboard when the list opens. */
interface Turned {
  /** The run that the page names, if it names one. */
  readonly runId: string | null;
  /** The work has another path too, whose request must not get the keyboard instead. */
  readonly isOneOfTwo: boolean;
}

// The keys work at once, without a click first: the first request that is there on opening gets
// the keyboard, and again when the person turns to the other path. One that comes later never
// takes it.
function useKeyboardOnOpen(
  list: RefObject<HTMLDivElement | null>,
  { runId, isOneOfTwo }: Turned,
  nothingWaits: boolean,
) {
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
    const isOnlyOwn = runId !== null && isOneOfTwo;
    const from = isOnlyOwn ? `[data-run="${CSS.escape(runId)}"] ` : "";
    const first = box.querySelector<HTMLElement>(`${from}[data-request]`);
    if (first !== null && document.activeElement === box) first.focus();
    if (first !== null || isOnlyOwn || nothingWaits) placed.current = runId;
  });
}

function Asked({
  waiting: { work, run, request },
  onOpenStep,
}: {
  readonly waiting: Waiting;
  readonly onOpenStep: (stepId: string) => void;
}) {
  // Two paths can ask the same at the same step.
  const path = work.runs.length > 1 ? drawnPaths[run.path] : undefined;
  return (
    <li data-run={run.runId} className="flex flex-col gap-2 border-b p-3">
      <button
        type="button"
        className="cursor-pointer self-start rounded-sm text-left text-xs text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onOpenStep(request.stepId)}
      >
        {path ? <b className="font-semibold text-foreground">{path}. </b> : null}
        {work.title}, {stepName(run.workflow, request.stepId)}
      </button>
      <RequestButtons
        runId={run.runId}
        request={request}
        path={path}
        titled
        onOpenChat={onOpenStep}
      />
    </li>
  );
}

/**
 * Every open question and permission, of the path on the page first, then of this work and of all
 * other work, with the answers. The keys 1 to 9 answer only the one that has the keyboard.
 */
export function NeedsYou({
  work,
  runId,
  onPlace,
  onClose,
}: {
  readonly work: WorkView;
  /** The run that the page names. */
  readonly runId: string | null;
  /** Goes to the step that asks. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  const { openWork } = useHost();
  const { state: rows } = useAllWork();
  const others = shownRows(rows)
    .filter((row) => row.requests > 0 && row.workId !== work.workId)
    .map((row) => row.workId);
  const { waiting, onWork } = useWaiting(work, others, shownRun(work, runId)?.runId ?? null);
  const nothing = waiting.length === 0 && others.length === 0;
  const list = useRef<HTMLDivElement>(null);
  useKeyboardOnOpen(list, { runId, isOneOfTwo: work.runs.length > 1 }, nothing && rows.length > 0);
  const openStep = ({ work: from, run }: Waiting, stepId: string) => {
    if (from.workId === work.workId) onPlace({ runId: run.runId, stepId });
    else openWork(from.workId, { runId: run.runId, stepId });
  };
  return (
    <SidePanel title="Needs you" onClose={onClose}>
      <div
        ref={list}
        tabIndex={-1}
        {...answering("list")}
        className="min-h-0 flex-1 overflow-auto outline-none"
      >
        <ul>
          {waiting.map((one) => (
            <Asked key={one.key} waiting={one} onOpenStep={(stepId) => openStep(one, stepId)} />
          ))}
        </ul>
        {others.map((workId) => (
          <Follow key={workId} workId={workId} onWork={onWork} />
        ))}
        {nothing ? <EmptyPlace>Nothing waits for you.</EmptyPlace> : null}
      </div>
    </SidePanel>
  );
}

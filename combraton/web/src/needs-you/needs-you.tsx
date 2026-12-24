import type { WorkView } from "@combraton/drawing/views";
import { type RefObject, useEffect, useRef } from "react";

import { useHost, type WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { shownRows } from "../sidebar/rows.ts";
import { useAllWork } from "../use-all-work.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { pressAnswerKey } from "./answer-key.ts";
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

function Asked({
  waiting: { work, run, request },
  onOpenStep,
}: {
  readonly waiting: Waiting;
  readonly onOpenStep: (stepId: string) => void;
}) {
  return (
    <li className="flex flex-col gap-2 border-b p-3">
      <button
        type="button"
        className="cursor-pointer self-start rounded-sm text-left text-xs text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onOpenStep(request.stepId)}
      >
        {work.title}, {stepName(run.workflow, request.stepId)}
      </button>
      <RequestButtons runId={run.runId} request={request} titled onOpenChat={onOpenStep} />
    </li>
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
    <SidePanel title="Needs you" onClose={onClose}>
      <div
        ref={list}
        tabIndex={-1}
        data-answers="list"
        onKeyDown={pressAnswerKey}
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

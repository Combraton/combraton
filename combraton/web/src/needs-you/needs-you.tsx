import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import { useHost, type WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { shownRows } from "../sidebar/rows.ts";
import { useAllWork } from "../use-all-work.ts";
import { useWork } from "../use-work.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { pressAnswerKey } from "./answer-key.ts";
import { RequestButtons } from "./request.tsx";

/** The open requests of one piece of work, each with the step that asks and its answers. */
function WorkRequests({
  work,
  onOpenStep,
}: {
  readonly work: WorkView;
  readonly onOpenStep: (runId: string, stepId: string) => void;
}) {
  return work.runs.flatMap((run) =>
    run.requests.map((request) => (
      <li key={`${run.runId} ${request.requestId}`} className="flex flex-col gap-2 border-b p-3">
        <button
          type="button"
          className="cursor-pointer self-start rounded-sm text-left text-xs text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onOpenStep(run.runId, request.stepId)}
        >
          {work.title}, {stepName(run.workflow, request.stepId)}
        </button>
        <p className="text-sm font-medium">{request.title}</p>
        <RequestButtons
          runId={run.runId}
          request={request}
          onOpenChat={(stepId) => onOpenStep(run.runId, stepId)}
        />
      </li>
    )),
  );
}

// Another piece of work is followed only while the list is open.
function OtherWork({ workId }: { readonly workId: string }) {
  const { state: work } = useWork(workId);
  const { openWork } = useHost();
  if (work === null) return null;
  return (
    <WorkRequests work={work} onOpenStep={(runId, stepId) => openWork(workId, { runId, stepId })} />
  );
}

/**
 * Every open question and permission, of this work first and then of all other work, with the
 * answers. The keys 1 to 9 answer the one that has the keyboard, or else the first.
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
  const { state: rows } = useAllWork();
  const others = shownRows(rows).filter((row) => row.requests > 0 && row.workId !== work.workId);
  const count = work.runs.reduce((sum, run) => sum + run.requests.length, others.length);
  const list = useRef<HTMLDivElement>(null);
  // The keys work at once, without a click first.
  useEffect(() => list.current?.focus(), []);
  return (
    <SidePanel title="Needs you" onClose={onClose}>
      <div
        ref={list}
        tabIndex={-1}
        onKeyDown={pressAnswerKey}
        className="min-h-0 flex-1 overflow-auto outline-none"
      >
        <ul>
          <WorkRequests work={work} onOpenStep={(runId, stepId) => onPlace({ runId, stepId })} />
          {others.map((row) => (
            <OtherWork key={row.workId} workId={row.workId} />
          ))}
        </ul>
        {count === 0 ? <EmptyPlace>Nothing waits for you.</EmptyPlace> : null}
      </div>
    </SidePanel>
  );
}

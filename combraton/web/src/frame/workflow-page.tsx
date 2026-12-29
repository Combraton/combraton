// The whole workflow on a page of its own, where "Chat" in the switch at the top leads.
import type { WorkView } from "@combraton/drawing/views";

import { RunFoot } from "../bars/run-foot.tsx";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { PausedHere } from "../errors/pause-foot.tsx";
import { useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { stepLook, StateWord } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { shownRun, stepName, withEdits } from "../work/reading.ts";
import type { Frame } from "./use-frame.ts";
import { WorkflowHead } from "./workflow-head.tsx";
import { WorkflowTabs } from "./workflow-tabs.tsx";

const row =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-input bg-card px-3 py-2 text-start text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

// The way to every chat of this workflow. It has none of its own yet, and says so.
function StepChats({ work, runId }: { readonly work: WorkView; readonly runId: string | null }) {
  const { openChat } = useHost();
  const run = shownRun(work, runId);
  const begun = (run?.steps ?? []).flatMap((view) => {
    const step = run?.workflow.steps.find(({ id }) => id === view.stepId);
    const { chatId } = view;
    return step && chatId !== null ? [{ view, step, chatId }] : [];
  });
  const from = work.startedFromChat;
  const isListed = begun.some(({ chatId }) => chatId === from?.chatId);
  return (
    <section
      aria-labelledby="step-chats"
      className="flex flex-col gap-2 border-b px-5 pt-4.5 pb-4.5 text-sm"
    >
      <h3 id="step-chats" className="font-semibold">
        The chats of its steps
      </h3>
      <p className="text-muted-foreground">
        {begun.length > 0
          ? "Each agent has a chat of its own. What you write there goes to that agent alone."
          : run === null
            ? "Nothing has run yet. The chat of each agent stands here once it begins."
            : run.endedAt === null
              ? "No agent has a chat yet. The chat of each one stands here once it begins."
              : "No agent has a chat in this run."}
      </p>
      <ul className="flex flex-col gap-1.5 empty:hidden">
        {from && !isListed ? (
          <li>
            <button type="button" className={row} onClick={() => openChat(from.chatId)}>
              Your chat, in which it began
            </button>
          </li>
        ) : null}
        {begun.map(({ view, step, chatId }) => (
          <li key={step.id}>
            <button type="button" className={row} onClick={() => openChat(chatId)}>
              <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} />
              <span className="min-w-0 flex-1 wrap-anywhere">
                {stepName(run?.workflow ?? null, step.id)}
              </span>
              <StateWord {...stepLook(view)} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The page: the same head and tabs as in the panel, in the middle and without the drawing. */
export function WorkflowPage({
  work,
  place,
  onPlace,
  frame,
}: {
  readonly work: WorkView;
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly frame: Frame;
}) {
  const { drawing } = useDrawingEdits(work);
  const { runId } = place;
  const run = shownRun(work, runId);
  return (
    // Not a container called "work": there is no drawing beside these tabs that says things for them.
    <main data-level="workflow" className="@container flex min-h-0 flex-1 flex-col bg-card">
      <div className="mx-auto w-full max-w-190">
        <WorkflowHead work={withEdits(work, run, drawing)} run={run}>
          <Button size="small" onClick={frame.leave ?? frame.toDrawing}>
            <DrawingIcon />
            Show the drawing
          </Button>
        </WorkflowHead>
      </div>
      <WorkflowTabs
        {...{ work, run, place }}
        isPage
        first={
          <>
            <PausedHere run={run} stepId={null} projectId={work.projectId} />
            <StepChats work={work} runId={runId} />
          </>
        }
        onPlace={onPlace}
        tab={frame.tab}
        onTab={(whole) => onPlace({ page: "workflow", runId, whole })}
      />
      <RunFoot {...{ work, place, onPlace }} />
    </main>
  );
}

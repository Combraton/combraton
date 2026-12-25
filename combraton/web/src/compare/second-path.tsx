// Starting a second path from a finished step: two buttons, what each does, and a note.
import type { Step } from "@combraton/drawing";
import type { BranchKind, RunView, WorkView } from "@combraton/drawing/views";
import { useRef, useState } from "react";

import { ProjectContext, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { NoteForm, wayNames } from "./redo-form.tsx";

// The two ways, one of which opens its form below. The keyboard goes back to the button on cancel.
function Ways({
  run,
  step,
  kinds,
  onStarted,
}: {
  readonly run: RunView;
  readonly step: Step;
  readonly kinds: readonly BranchKind[];
  readonly onStarted: (runId: string) => void;
}) {
  const [open, setOpen] = useState<BranchKind | null>(null);
  const openers = useRef(new Map<BranchKind, HTMLButtonElement>());
  return (
    // In a low window it scrolls, so that the sentence, the note and the button can all be reached.
    <div className="flex min-h-0 flex-col gap-2 overflow-auto px-3 py-2">
      <div className="flex flex-wrap gap-2">
        {kinds.map((kind) => (
          <Button
            key={kind}
            size="small"
            ref={(button) => {
              if (button) openers.current.set(kind, button);
            }}
            aria-expanded={open === kind}
            className="aria-expanded:bg-accent"
            onClick={() => setOpen(open === kind ? null : kind)}
          >
            {wayNames[kind]}
          </Button>
        ))}
      </div>
      {open === null ? null : (
        <NoteForm
          key={open}
          run={run}
          step={step}
          kind={open}
          onStarted={onStarted}
          onCancel={() => {
            openers.current.get(open)?.focus();
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

// The server would turn both ways down, so they are off.
function Closed({ kinds, why }: { readonly kinds: readonly BranchKind[]; readonly why: string }) {
  return (
    <div className="flex flex-col gap-2 px-3 py-2">
      <div className="flex flex-wrap gap-2">
        {kinds.map((kind) => (
          <Button key={kind} size="small" disabled>
            {wayNames[kind]}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{why}</p>
    </div>
  );
}

const whyClosed = ({ mergedAt, folderRemoved }: RunView): string | null => {
  if (mergedAt !== null) {
    return "The first path is in your folder already, so another one could never go there.";
  }
  return folderRemoved
    ? "You removed the folder of this run, so nothing can start from it. Start a new run."
    : null;
};

/**
 * For the panel of a step: try another way from here. Nothing shows until the step has ended, and
 * once there is a second path it says so and leads to the comparison.
 */
export function SecondPath({
  work,
  run,
  stepId,
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly stepId: string;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const step = run.workflow.steps.find((one) => one.id === stepId);
  const state = run.steps.find((one) => one.stepId === stepId)?.state;
  if (!step || (state !== "done" && state !== "failed" && state !== "stopped")) return null;
  if (work.runs.length > 1) {
    return (
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
        <span className="text-muted-foreground">This work has its second path already.</span>
        <Button size="small" onClick={() => onPlace({ page: "compare" })}>
          Compare the two paths
        </Button>
      </div>
    );
  }
  const hasNext = run.workflow.steps.some((one) => one.after.includes(stepId));
  const kinds: readonly BranchKind[] = state === "done" && hasNext ? ["branch", "redo"] : ["redo"];
  const why = whyClosed(run);
  if (why !== null) return <Closed kinds={kinds} why={why} />;
  return (
    <ProjectContext value={work.projectId}>
      <Ways
        key={`${run.runId} ${stepId}`}
        run={run}
        step={step}
        kinds={kinds}
        onStarted={(runId) => onPlace({ page: "compare", runId })}
      />
    </ProjectContext>
  );
}

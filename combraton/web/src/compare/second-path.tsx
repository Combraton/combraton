// Starting a second path from a finished step: two buttons, what each does, and a note.
import type { Step } from "@combraton/drawing";
import type { BranchedFrom, BranchKind, RunView, WorkView } from "@combraton/drawing/views";
import { GitBranchIcon, RotateCcwIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { showNewPath } from "../drawing/new-path.tsx";
import { ProjectContext, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { PanelRow } from "../step/panel-row.tsx";
import { NoteForm, wayNames } from "./redo-form.tsx";

const icons: Readonly<Record<BranchKind, ReactNode>> = {
  branch: <GitBranchIcon aria-hidden />,
  redo: <RotateCcwIcon aria-hidden />,
};

/** What else stands in the row of these buttons. */
interface Beside {
  /** The parts of the panel, on the left. */
  readonly parts?: ReactNode;
  /** Buttons before these. */
  readonly buttons?: ReactNode;
}

interface WaysProps {
  readonly run: RunView;
  readonly step: Step;
  readonly kinds: readonly BranchKind[];
  readonly beside: Beside;
  /** The work has its second path, which leads to the comparison. */
  readonly isBegun: boolean;
  readonly began: BranchedFrom | null;
  readonly onCompare: () => void;
  readonly onStarted: (runId: string, stepId: string) => void;
}

// The two ways, one of which opens its form below. The keyboard goes back to the button on cancel.
// A form stays open when another window starts the new path, with what the person wrote in it.
function Ways({ run, step, kinds, beside, isBegun, began, onCompare, onStarted }: WaysProps) {
  const [open, setOpen] = useState<BranchKind | null>(null);
  const openers = useRef(new Map<BranchKind, HTMLButtonElement>());
  const ways = kinds.map((kind) => (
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
      {icons[kind]}
      {wayNames[kind]}
    </Button>
  ));
  const toCompare = useRef<HTMLButtonElement>(null);
  const cancel = () => {
    const opener = open === null ? null : openers.current.get(open);
    (toCompare.current ?? opener)?.focus();
    setOpen(null);
  };
  const form =
    open === null ? null : (
      <NoteForm
        key={open}
        kind={open}
        {...{ run, step, began, onStarted }}
        isTooLate={isBegun}
        onCancel={cancel}
      />
    );
  const begun = <p className="text-muted-foreground">This work has its new path already.</p>;
  const compare = (
    <Button size="small" ref={toCompare} onClick={onCompare}>
      Compare the two paths
    </Button>
  );
  // One row for both, so that the open form is the same one and keeps its words.
  return (
    <PanelRow {...beside} ways={isBegun ? compare : ways}>
      {form ?? (isBegun ? begun : null)}
    </PanelRow>
  );
}

const whyClosed = ({ mergedAt, folderRemoved, pause }: RunView): string | null => {
  // Nobody pressed a button for this one: the folder went away outside of the app.
  if (pause?.why === "folderMissing") {
    return "The folder of this run is gone, so nothing can start from it.";
  }
  if (mergedAt !== null) {
    return "The first path is in your folder already, so another one could never go there.";
  }
  return folderRemoved
    ? "You removed the folder of this run, so nothing can start from it. Press “Run it again”."
    : null;
};

// The server would turn every way down, so they are off, and a sentence says why.
function Closed({ kinds, beside, why }: Pick<WaysProps, "kinds" | "beside"> & { why: string }) {
  const ways = kinds.map((kind) => (
    <Button key={kind} size="small" disabled>
      {icons[kind]}
      {wayNames[kind]}
    </Button>
  ));
  return (
    <PanelRow {...beside} ways={ways}>
      <p className="text-muted-foreground">{why}</p>
    </PanelRow>
  );
}

/**
 * The row under the head of a step's panel, with the ways to try it another way from here. They show
 * once the step has ended. With a second path there already, it leads to the comparison.
 */
export function SecondPath({
  work,
  run,
  stepId,
  onPlace,
  ...beside
}: Beside & {
  readonly work: WorkView;
  readonly run: RunView;
  readonly stepId: string;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const step = run.workflow.steps.find((one) => one.id === stepId);
  const state = run.steps.find((one) => one.stepId === stepId)?.state;
  if (!step || (state !== "done" && state !== "failed" && state !== "stopped")) {
    return <PanelRow {...beside} />;
  }
  const isBegun = work.runs.length > 1;
  const hasNext = run.workflow.steps.some((one) => one.after.includes(stepId));
  const kinds: readonly BranchKind[] = state === "done" && hasNext ? ["branch", "redo"] : ["redo"];
  const why = isBegun ? null : whyClosed(run);
  if (why !== null) return <Closed {...{ kinds, beside, why }} />;
  return (
    <ProjectContext value={work.projectId}>
      <Ways
        key={`${run.runId} ${stepId}`}
        {...{ run, step, kinds, beside, isBegun }}
        began={work.runs[1]?.branchedFrom ?? null}
        onCompare={() => onPlace({ page: "compare" })}
        onStarted={showNewPath(onPlace)}
      />
    </ProjectContext>
  );
}

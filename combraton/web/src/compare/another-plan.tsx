// "Try another plan" at the end of a run: the question about the new path opens at once.
import type { Step } from "@combraton/drawing";
import type { BranchedFrom, BranchKind, RunView, WorkView } from "@combraton/drawing/views";
import { Activity, type ComponentProps, useEffect, useRef, useState } from "react";

import { showNewPath } from "../drawing/new-path.tsx";
import { ProjectContext, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { noChoice } from "../receipt/typed.ts";
import { BranchDialog } from "./branch-dialog.tsx";
import { NoteForm, wayNames } from "./redo-form.tsx";

/** How another plan begins: after a step that stays, or with that step done again. */
export interface WayAgain {
  readonly step: Step;
  readonly kind: BranchKind;
}

interface QuestionProps {
  readonly run: RunView;
  readonly onStarted: (runId: string, stepId: string) => void;
  readonly onClose: () => void;
}

// The form for the same step again.
function RedoDialog({
  onClose,
  ...props
}: QuestionProps & {
  readonly step: Step;
  readonly isTooLate: boolean;
  readonly began: BranchedFrom | null;
  readonly onNote: (note: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // A dialog that opens gives the keyboard to its first field, which here is who does it.
  useEffect(() => box.current?.querySelector("textarea")?.focus(), []);
  return (
    <Dialog title={wayNames.redo} onClose={onClose}>
      <div ref={box}>
        <NoteForm kind="redo" {...props} onCancel={onClose} />
      </div>
    </Dialog>
  );
}

// What the person wrote in the form stays with it while the question is closed.
function Redo({ isOpen, ...props }: ComponentProps<typeof RedoDialog> & { isOpen: boolean }) {
  return (
    <Activity mode={isOpen ? "visible" : "hidden"}>
      <RedoDialog {...props} />
    </Activity>
  );
}

interface AnotherPlanProps {
  readonly work: WorkView;
  readonly run: RunView;
  /** `null` where no other plan can start. */
  readonly way: WayAgain | null;
  /** `null` while there is one path. */
  readonly onCompare: (() => void) | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

/**
 * The button, with the question it asks. What the person wrote there stays when they close it, and
 * when another window starts the new path meanwhile. Then the button compares the two.
 */
export function AnotherPlan({ work, run, way, onCompare, onPlace }: AnotherPlanProps) {
  const [asked, setAsked] = useState<WayAgain | null>(null);
  const [isOpen, setOpen] = useState(false);
  // Of "Redo this step" the form itself keeps the note, and only says here what it is.
  const [chosen, setChosen] = useState(noChoice);
  const isTooLate = onCompare !== null;
  // Without its button nobody can open a closed question again.
  const canSend = !isTooLate && (isOpen || way !== null);
  const place = `Your note for “${asked?.step.name}”`;
  useWarnBeforeClose(chosen.note.trim() !== "" && canSend, place);
  const ask = () => {
    setAsked(asked ?? way);
    setOpen(true);
  };
  const question = {
    run,
    isTooLate,
    onClose: () => setOpen(false),
    onStarted: showNewPath(onPlace),
  };
  return (
    <ProjectContext value={work.projectId}>
      {/* One button for both, so that the keyboard comes back to it. */}
      {way === null && onCompare === null ? null : (
        <Button size="small" onClick={onCompare ?? ask}>
          {onCompare ? "Compare paths" : "Try another plan"}
        </Button>
      )}
      {asked?.kind === "redo" ? (
        <Redo
          {...question}
          step={asked.step}
          isOpen={isOpen}
          began={work.runs[1]?.branchedFrom ?? null}
          onNote={(note) => setChosen({ ...chosen, note })}
        />
      ) : null}
      {asked?.kind === "branch" && isOpen ? (
        <BranchDialog
          {...question}
          chosen={{ ...chosen, stepId: chosen.stepId ?? asked.step.id }}
          onChosen={setChosen}
          startsAtNote
        />
      ) : null}
    </ProjectContext>
  );
}

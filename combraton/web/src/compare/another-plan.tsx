// "Try another plan" at the end of a run: the question about the new path opens at once.
import type { Step } from "@combraton/drawing";
import type { BranchKind, RunView, WorkView } from "@combraton/drawing/views";
import { useEffect, useRef, useState } from "react";

import { ProjectContext, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { noChoice } from "../receipt/typed.ts";
import { isTyping } from "../work/keeps-words.ts";
import { BranchDialog } from "./branch-dialog.tsx";
import { NoteForm, wayNames } from "./redo-form.tsx";

/** How another plan begins: after a step that stays, or with that step done again. */
export interface WayAgain {
  readonly step: Step;
  readonly kind: BranchKind;
}

interface QuestionProps {
  readonly run: RunView;
  readonly step: Step;
  readonly onStarted: (runId: string) => void;
  readonly onClose: () => void;
}

// The form for the same step again. Escape leaves it alone while words are in it.
function RedoDialog({ run, step, onStarted, onClose }: QuestionProps) {
  const box = useRef<HTMLDivElement>(null);
  // A dialog that opens gives the keyboard to its first field, which here is who does it.
  useEffect(() => box.current?.querySelector("textarea")?.focus(), []);
  const close = () => {
    if (box.current === null || !isTyping(box.current)) onClose();
  };
  return (
    <Dialog title={wayNames.redo} onClose={close}>
      <div ref={box}>
        <NoteForm kind="redo" {...{ run, step, onStarted }} onCancel={onClose} />
      </div>
    </Dialog>
  );
}

/** The button, with the question it asks. What the person wrote there stays when they close it. */
export function AnotherPlan({
  work,
  run,
  way: { step, kind },
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly way: WayAgain;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const [chosen, setChosen] = useState({ ...noChoice, stepId: step.id });
  const question = {
    run,
    onClose: () => setOpen(false),
    // The drawing shows the new path begin beside the first one.
    onStarted: (runId: string) => onPlace({ page: "drawing", runId, paths: "both" }),
  };
  return (
    <ProjectContext value={work.projectId}>
      <Button size="small" onClick={() => setOpen(true)}>
        Try another plan
      </Button>
      {!isOpen ? null : kind === "redo" ? (
        <RedoDialog {...question} step={step} />
      ) : (
        <BranchDialog
          {...question}
          chosen={chosen}
          onChosen={(next) => setChosen({ ...next, stepId: next.stepId ?? step.id })}
          startsAtNote
        />
      )}
    </ProjectContext>
  );
}

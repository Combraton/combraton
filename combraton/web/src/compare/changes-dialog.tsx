// "Branch from here with these changes": the step runs again on a new path, with what the person changed.
import { showSentence, type Step } from "@combraton/drawing";
import type { GivenChange, RunView } from "@combraton/drawing/views";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { showNewPath } from "../drawing/new-path.tsx";
import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Question } from "../receipt/question-parts.tsx";
import { Reading } from "../receipt/reading.tsx";
import { type Asking, useAsking, useLook } from "../receipt/use-asking.ts";
import type { KeptChanges } from "../step/kept-changes.ts";
import { isAgents, KeptAndAgain } from "./branch-lists.tsx";
import { Changes, NotAlong, TooLate } from "./changes-list.tsx";
import { useStartPath } from "./start-path.ts";
import { whoDid, WhoField } from "./who-field.tsx";

interface AskProps {
  readonly run: RunView;
  readonly step: Step;
  readonly changes: readonly GivenChange[];
  /** The changes, the note and the agent, which are kept until they are sent. */
  readonly kept: KeptChanges;
  readonly onClose: () => void;
}

function NoteAndWho({ step, kept }: Pick<AskProps, "step" | "kept">) {
  return (
    <>
      <Field label="What else should be different?">
        <textarea
          rows={3}
          value={kept.note}
          placeholder="You can leave this empty."
          onChange={(event) => kept.write(event.target.value)}
          className={fieldLook}
        />
      </Field>
      {isAgents(step) ? (
        <div className="flex flex-col gap-1.5 text-sm">
          <WhoField before={whoDid(step)} value={kept.by} onChange={kept.choose} />
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Only “{showSentence(step.name)}” is told these changes, each time it runs on the new path.
        The new path gets its own copy of the files. The first path stays on the drawing, as it is.
        There is room for one.
      </p>
    </>
  );
}

function Look({
  asking,
  onStart,
  ...props
}: AskProps & { readonly asking: Asking; readonly onStart: () => void }) {
  const { run, step, changes, kept: mine, onClose } = props;
  const { branchPlaces } = useCalls();
  const { runId } = run;
  const ask = useCallback(
    () => branchPlaces({ runId, redo: step.id }),
    [branchPlaces, runId, step.id],
  );
  const { value, problem, hasMoved } = useLook(run, ask);
  if (!value) {
    const again = { onAgain: asking.lookAgain, onCancel: onClose };
    return <Reading words="Looking at what can be kept." problem={problem} {...again} />;
  }
  const kept = value.places.find(({ stepId }) => stepId === step.id)?.kept ?? [];
  const { steps } = run.workflow;
  return (
    <Question
      words="Start the new path"
      busy="Starting the new path."
      off={false}
      isOld={hasMoved}
      asking={asking}
      onYes={onStart}
      onCancel={onClose}
    >
      <KeptAndAgain
        run={run}
        kept={steps.filter(({ id }) => kept.includes(id))}
        again={steps.filter(({ id }) => !kept.includes(id))}
      />
      <Changes run={run} changes={changes} />
      <NotAlong run={run} except={step.id} />
      <NoteAndWho step={step} kept={mine} />
    </Question>
  );
}

// Another window was first. What the person changed and wrote stands in the tab behind this.
function Late({
  run,
  changes,
  kept,
  isBegun,
  onClose,
}: Omit<AskProps, "step"> & { readonly isBegun: boolean }) {
  const hasChanges = kept.isLate && changes.length > 0;
  return (
    <>
      <TooLate {...{ isBegun, hasChanges }} hasNote={kept.isLate && kept.note.trim() !== ""} />
      {hasChanges ? <Changes run={run} changes={changes} /> : null}
      <div className="flex justify-end">
        <Button autoFocus onClick={onClose}>
          Back to the step
        </Button>
      </div>
    </>
  );
}

/** Names what the person changed for a step, what stays and what runs again, and starts the path. */
export function ChangesDialog({
  onPlace,
  isClosed,
  isBegun,
  ...props
}: AskProps & {
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** No path can start from this run any more. */
  readonly isClosed: boolean;
  /** The reason is that the work has its second path. */
  readonly isBegun: boolean;
}) {
  const { run, step, changes, kept, onClose } = props;
  const startPath = useStartPath(run, step, kept);
  const asking = useAsking();
  const start = () =>
    asking.send(async () => {
      const runId = await startPath({ kind: "redo", note: kept.note, by: kept.by, changes });
      onClose();
      showNewPath(onPlace)(runId, step.id);
      return "done";
    });
  return (
    <Dialog
      title="Branch from here"
      wide
      cross
      onClose={onClose}
      holds={asking.isBusy}
      focusTitle={asking.looks}
    >
      {isClosed && !asking.isBusy ? (
        <Late {...props} isBegun={isBegun} />
      ) : (
        <Look key={asking.looks} {...props} asking={asking} onStart={start} />
      )}
      {asking.problem ? <ProblemNote problem={asking.problem} /> : null}
    </Dialog>
  );
}

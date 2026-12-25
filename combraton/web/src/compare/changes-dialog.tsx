// "Branch from here with these changes": the step runs again on a new path, with what the person changed.
import { showSentence, type Step } from "@combraton/drawing";
import type { GivenChange, RunView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { showNewPath } from "../drawing/new-path.tsx";
import type { WorkPlace } from "../host.ts";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook, fieldName } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Question } from "../receipt/question-parts.tsx";
import { Reading } from "../receipt/reading.tsx";
import { type Asking, useAsking, useLook } from "../receipt/use-asking.ts";
import { capital, changedParts } from "../receipt/words.ts";
import { KeptAndAgain } from "./branch-lists.tsx";
import { WhoField, type Who } from "./redo-form.tsx";

interface AskProps {
  readonly run: RunView;
  readonly step: Step;
  readonly changes: readonly GivenChange[];
  /** The note for the new path. It is kept with the changes until they are sent. */
  readonly note: string;
  readonly onNote: (note: string) => void;
  readonly onClose: () => void;
}

// Each change by its name. The texts themselves stand in the tab behind the question.
function Changes({ run, changes }: Pick<AskProps, "run" | "changes">) {
  const { rewritten, leftOut } = changedParts(changes, run.workflow);
  const lines = [
    ...rewritten.map((part) => ({ part, did: "you changed it" })),
    ...leftOut.map((part) => ({ part, did: "left out" })),
  ];
  return (
    <section aria-labelledby="given-changes" className="flex flex-col gap-1 text-sm">
      <h3 id="given-changes" className={fieldName}>
        What this step is given otherwise
      </h3>
      {lines.length === 0 ? (
        <p>Nothing. You have not changed or removed anything.</p>
      ) : (
        <ul className="flex list-disc flex-col gap-0.5 ps-4.5">
          {lines.map(({ part, did }) => (
            <li key={`${part} ${did}`} className="wrap-anywhere">
              {capital(showSentence(part))}: {did}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function NoteAndWho({
  step,
  note,
  onNote,
  onWho,
}: Pick<AskProps, "step" | "note" | "onNote"> & { readonly onWho: (by: Who | null) => void }) {
  return (
    <>
      <Field label="What else should be different?">
        <textarea
          rows={3}
          value={note}
          placeholder="You can leave this empty."
          onChange={(event) => onNote(event.target.value)}
          className={fieldLook}
        />
      </Field>
      <div className="flex flex-col gap-1.5 text-sm">
        <WhoField onChange={onWho} />
      </div>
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
}: AskProps & { readonly asking: Asking; readonly onStart: (by: Who | null) => void }) {
  const { run, step, changes, note, onNote, onClose } = props;
  const { branchPlaces } = useCalls();
  const [by, setBy] = useState<Who | null>(null);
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
      onYes={() => onStart(by)}
      onCancel={onClose}
    >
      <KeptAndAgain
        run={run}
        kept={steps.filter(({ id }) => kept.includes(id))}
        again={steps.filter(({ id }) => !kept.includes(id))}
      />
      <Changes run={run} changes={changes} />
      <NoteAndWho {...{ step, note, onNote }} onWho={setBy} />
    </Question>
  );
}

/** Names what the person changed for a step, what stays and what runs again, and starts the path. */
export function ChangesDialog({
  kept,
  onPlace,
  ...props
}: Pick<AskProps, "run" | "step" | "changes" | "onClose"> & {
  readonly kept: {
    readonly note: string;
    readonly write: (note: string) => void;
    readonly drop: () => void;
  };
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { run, step, changes, onClose } = props;
  const { branchFrom } = useCalls();
  const asking = useAsking();
  const start = (by: Who | null) =>
    asking.send(async () => {
      const from = { runId: run.runId, stepId: step.id, kind: "redo" } as const;
      const made = await branchFrom({ ...from, note: kept.note.trim(), by, changes });
      kept.drop();
      showNewPath(onPlace)(made.runId);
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
      <Look
        key={asking.looks}
        {...props}
        asking={asking}
        note={kept.note}
        onNote={kept.write}
        onStart={start}
      />
      {asking.problem ? <ProblemNote problem={asking.problem} /> : null}
    </Dialog>
  );
}

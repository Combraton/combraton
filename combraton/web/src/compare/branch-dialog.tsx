// "Branch from a step": a new path from the receipt. The person picks how far it goes back, and sees
// what stays, what runs again and what that cost the last time.
import { isWriter, showSentence, type Step } from "@combraton/drawing";
import type { BranchPlace, RunView } from "@combraton/drawing/views";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Question } from "../receipt/question-parts.tsx";
import { Reading } from "../receipt/reading.tsx";
import { noChoice } from "../receipt/typed.ts";
import { type Asking, useAsking, useLook } from "../receipt/use-asking.ts";
import { isAgents, KeptAndAgain } from "./branch-lists.tsx";

/** What the person picked and wrote. It stays when the places are read again. */
export interface BranchChoice {
  /** `null` until they pick a step. */
  readonly stepId: string | null;
  readonly note: string;
}

interface FormProps {
  readonly run: RunView;
  readonly asking: Asking;
  readonly chosen: BranchChoice;
  readonly onChosen: (chosen: BranchChoice) => void;
  readonly onStart: (stepId: string, note: string) => void;
  readonly onCancel: () => void;
}

// Before a choice: the last place where nothing was built yet, so that all of it is done another way.
const firstChoice = (places: readonly BranchPlace[], { steps }: RunView["workflow"]) =>
  places.findLast(({ kept }) => !steps.some((step) => kept.includes(step.id) && isWriter(step))) ??
  places[0];

function StepField({
  steps,
  places,
  place,
  onChange,
}: {
  readonly steps: readonly Step[];
  readonly places: readonly BranchPlace[];
  readonly place: BranchPlace;
  readonly onChange: (stepId: string) => void;
}) {
  return (
    <Field label="Go back to the end of">
      <select
        value={place.stepId}
        onChange={(event) => onChange(event.target.value)}
        className={fieldLook}
      >
        {places.map(({ stepId }) => (
          <option key={stepId} value={stepId}>
            {showSentence(steps.find(({ id }) => id === stepId)?.name ?? stepId)}
          </option>
        ))}
      </select>
    </Field>
  );
}

function NoteField({
  note,
  onChange,
}: {
  readonly note: string;
  readonly onChange: (note: string) => void;
}) {
  return (
    <Field label="What should be different?">
      <textarea
        rows={3}
        value={note}
        placeholder="For example: do not add a table. You can leave this empty."
        onChange={(event) => onChange(event.target.value)}
        className={fieldLook}
      />
    </Field>
  );
}

function Form({
  run,
  place,
  places,
  isOld,
  asking,
  chosen,
  onChosen,
  onStart,
  onCancel,
}: FormProps & {
  readonly place: BranchPlace;
  readonly places: readonly BranchPlace[];
  readonly isOld: boolean;
}) {
  const { steps } = run.workflow;
  const again = steps.filter(({ id }) => !place.kept.includes(id));
  // Without an agent nobody would read a note, and the server turns it down.
  const isRead = again.some(isAgents);
  return (
    <Question
      words="Start the new path"
      busy="Starting the new path."
      off={false}
      isOld={isOld}
      asking={asking}
      onYes={() => onStart(place.stepId, isRead ? chosen.note.trim() : "")}
      onCancel={onCancel}
    >
      <StepField
        {...{ steps, places, place }}
        onChange={(stepId) => onChosen({ ...chosen, stepId })}
      />
      <KeptAndAgain
        run={run}
        kept={steps.filter(({ id }) => place.kept.includes(id))}
        again={again}
      />
      {isRead ? (
        <NoteField note={chosen.note} onChange={(note) => onChosen({ ...chosen, note })} />
      ) : null}
      <p className="text-sm text-muted-foreground">
        The new path gets its own copy of the files. The first path stays on the drawing, as it is.
        There is room for one.
      </p>
    </Question>
  );
}

const noPlace = {
  message: "Nothing can go on from the end of a step of this run.",
  nextAction: "Open a step in the drawing to do it again.",
};

function Look(props: FormProps) {
  const { run, asking, chosen, onCancel } = props;
  const { branchPlaces } = useCalls();
  const { runId } = run;
  const ask = useCallback(() => branchPlaces({ runId }), [branchPlaces, runId]);
  const { value, problem, hasMoved } = useLook(run, ask);
  if (!value) {
    const again = { onAgain: asking.lookAgain, onCancel };
    return <Reading words="Looking at what can be kept." problem={problem} {...again} />;
  }
  const { places } = value;
  const place =
    places.find(({ stepId }) => stepId === chosen.stepId) ?? firstChoice(places, run.workflow);
  if (place === undefined) return <ProblemNote problem={noPlace} />;
  return <Form {...props} {...{ place, places }} isOld={hasMoved} />;
}

/** Asks from where a new path goes on, and starts it. */
export function BranchDialog({
  run,
  chosen,
  onChosen,
  onStarted,
  onClose,
}: {
  readonly run: RunView;
  readonly chosen: BranchChoice;
  readonly onChosen: (chosen: BranchChoice) => void;
  readonly onStarted: (runId: string) => void;
  readonly onClose: () => void;
}) {
  const { branchFrom } = useCalls();
  const asking = useAsking();
  const start = (stepId: string, note: string) =>
    asking.send(async () => {
      const made = await branchFrom({ runId: run.runId, stepId, kind: "branch", note, by: null });
      onChosen(noChoice);
      onStarted(made.runId);
      return "done";
    });
  return (
    <Dialog
      title="Branch from a step"
      wide
      cross
      onClose={onClose}
      holds={asking.isBusy}
      focusTitle={asking.looks}
    >
      <Look
        key={asking.looks}
        {...{ run, asking, chosen, onChosen }}
        onStart={start}
        onCancel={onClose}
      />
      {asking.problem ? <ProblemNote problem={asking.problem} /> : null}
    </Dialog>
  );
}

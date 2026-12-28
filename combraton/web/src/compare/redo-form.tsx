// The form of a new path: what will happen, who does the step this time, and a note.
import type { AgentStep, ReviewStep, Step } from "@combraton/drawing";
import type { BranchedFrom, BranchKind, GivenChange, RunView } from "@combraton/drawing/views";
import { useId, useState } from "react";

import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useKeyboardKept } from "../parts/use-keyboard-kept.ts";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { noteNotSent, useKeptChanges } from "../step/kept-changes.ts";
import { useSend } from "../use-send.ts";
import { Changes, NotAlong, TooLate } from "./changes-list.tsx";
import { isAgents } from "./branch-lists.tsx";
import { useChangesToSend, useStartPath } from "./start-path.ts";
import { pathField, type Who, WhoField } from "./who-field.tsx";

/** The two ways of a new path, by the names on their buttons. */
export const wayNames: Readonly<Record<BranchKind, string>> = {
  branch: "Branch from here",
  redo: "Redo this step",
};

const wayWords: Readonly<Record<BranchKind, string>> = {
  branch: "This step and its result stay. Only the steps after it run again.",
  redo: "The new path starts from the files as they were before this step.",
};

function NoteField({
  value,
  readOnly,
  onChange,
}: {
  readonly value: string;
  readonly readOnly: boolean;
  readonly onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="font-medium">
        What should be different this time?
      </label>
      <textarea
        id={id}
        autoFocus
        rows={3}
        value={value}
        readOnly={readOnly}
        placeholder="You can leave this empty."
        onChange={(event) => onChange(event.target.value)}
        className={`w-full ${pathField}`}
      />
    </>
  );
}

const whatHappens = (kind: BranchKind) =>
  `${wayWords[kind]} This is a new path in a folder of its own: the first one stays as it is. There is room for one.`;

interface FormProps {
  readonly run: RunView;
  readonly step: Step;
  readonly kind: BranchKind;
  /** Another window has started the new path while this form was open. */
  readonly isTooLate?: boolean;
  /** What that path began with. It can be this very form, when the answer to it was lost. */
  readonly began?: BranchedFrom | null;
  /** Hears what the person writes, for who keeps the form while it is closed. */
  readonly onNote?: (note: string) => void;
  readonly onStarted: (runId: string, stepId: string) => void;
  readonly onCancel: () => void;
}

// Only "Redo this step" takes the changes of the tab "Given" along. Of all others the form says no.
function Along({
  run,
  step,
  kind,
  changes,
}: FormProps & { readonly changes: readonly GivenChange[] }) {
  if (kind === "branch") return <NotAlong run={run} />;
  return (
    <>
      {changes.length === 0 ? null : <Changes {...{ run, changes }} />}
      <NotAlong run={run} except={step.id} />
    </>
  );
}

function FormButtons({
  kind,
  isTooLate,
  off,
  onCancel,
}: Pick<FormProps, "kind" | "onCancel"> & { readonly isTooLate: boolean; readonly off: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {isTooLate ? null : (
        <Button type="submit" look="main" size="small" disabled={off}>
          {wayNames[kind]}
        </Button>
      )}
      <Button look="quiet" size="small" onClick={onCancel}>
        {isTooLate ? "Close" : "Cancel"}
      </Button>
    </div>
  );
}

// Who did the step before, as the drawing says it.
const whoDid = ({ agent, model, effort }: AgentStep | ReviewStep): Who => ({
  agent,
  model: model ?? null,
  ...(effort === undefined ? {} : { effort }),
});

// What the person wrote here, which begins with what they wrote in the question of the tab "Given".
function useWish({ run, step, kind, onNote }: FormProps) {
  const { workId, runId } = run;
  const kept = useKeptChanges({ workId, runId, stepId: step.id, name: step.name });
  const isRedo = kind === "redo";
  const [note, setOwn] = useState(isRedo ? kept.note : "");
  const setNote = (words: string) => {
    setOwn(words);
    onNote?.(words);
  };
  const [by, setBy] = useState<Who | null>(isRedo ? kept.by : null);
  const { value, problem } = useChangesToSend(run, step, isRedo ? kept : { drafts: [] });
  const isOwn = note.trim() !== "" && !(isRedo && note === kept.note);
  return { kept, note, setNote, by, setBy, changes: value, problem, isOwn };
}

/** Says what the chosen way does before the click, and starts the new path. */
export function NoteForm(props: FormProps) {
  const { run, step, kind, began = null, onStarted, onCancel } = props;
  const sending = useSend();
  const { kept, note, setNote, by, setBy, changes, problem, isOwn } = useWish(props);
  const startPath = useStartPath(run, step, kept);
  // While it is under way the path that began is most likely this one.
  const isTooLate = props.isTooLate === true && !sending.off;
  useWarnBeforeClose(isOwn && !sending.sent && !isTooLate, `Your note for “${step.name}”`);
  const start = async () => {
    if (changes === null) return;
    onStarted(await startPath({ kind, note, by, changes }), step.id);
  };
  const wrong = sending.problem ?? problem;
  const left = noteNotSent({ runId: run.runId, stepId: step.id, kind }, note, began);
  const late = {
    hasChanges: kind === "redo" && kept.isLate && kept.drafts.length > 0,
    hasNote: left.trim() !== "",
  };
  const keyboard = useKeyboardKept<HTMLFormElement>();
  return (
    <form
      {...keyboard}
      aria-label={wayNames[kind]}
      className="flex w-full flex-col gap-2 text-sm outline-none"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isTooLate) void sending.send(start);
      }}
    >
      {isTooLate ? (
        <TooLate isBegun {...late} />
      ) : (
        <>
          <p>{whatHappens(kind)}</p>
          <Along {...props} changes={changes ?? []} />
          {kind === "redo" && isAgents(step) ? (
            <WhoField before={whoDid(step)} value={by} onChange={setBy} />
          ) : null}
        </>
      )}
      <NoteField value={note} readOnly={isTooLate} onChange={setNote} />
      <FormButtons {...{ kind, isTooLate, onCancel }} off={sending.off || changes === null} />
      {wrong ? <ProblemNote problem={wrong} /> : null}
    </form>
  );
}

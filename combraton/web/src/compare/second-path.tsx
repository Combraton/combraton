// Starting a second path from a finished step: two buttons, what each does, and a note.
import type { Step } from "@combraton/drawing";
import type { BranchKind, RunView, WorkView } from "@combraton/drawing/views";
import { useId, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

const names: Readonly<Record<BranchKind, string>> = {
  branch: "Branch from here",
  redo: "Redo this step",
};

/** What "Redo this step" does to this kind of step, said before the click. */
export function redoWords(step: Step): string {
  const again = "runs again on the files as they are, and then the steps after it run.";
  if (step.kind === "question")
    return "You are asked again, and then the steps after it run again.";
  if (step.kind === "check" || step.kind === "review") {
    return `This ${step.kind} changes no file. It ${again}`;
  }
  if (step.files === "reads") return `This step only reads. It ${again}`;
  return "In the second path the files are as they were before this step: what was changed since, also by you, is not in them. The step runs again, and then the steps after it.";
}

const words = (kind: BranchKind, step: Step) =>
  kind === "redo"
    ? redoWords(step)
    : "This step and its result stay. Only the steps after it run again.";

function NoteField({
  value,
  onChange,
}: {
  readonly value: string;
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
        placeholder="You can leave this empty."
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-input bg-popover px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </>
  );
}

function NoteForm({
  runId,
  step,
  kind,
  onStarted,
  onCancel,
}: {
  readonly runId: string;
  readonly step: Step;
  readonly kind: BranchKind;
  readonly onStarted: (runId: string) => void;
  readonly onCancel: () => void;
}) {
  const { branchFrom } = useCalls();
  const sending = useSend();
  const [note, setNote] = useState("");
  const stepId = step.id;
  return (
    <form
      aria-label={names[kind]}
      className="flex w-full flex-col gap-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void sending.send(async () => {
          const made = await branchFrom({ runId, stepId, kind, note: note.trim(), by: null });
          onStarted(made.runId);
        });
      }}
    >
      <p>
        {words(kind, step)} This is a second path in a folder of its own: the first one stays as it
        is. There is room for one.
      </p>
      <NoteField value={note} onChange={setNote} />
      <div className="flex gap-2">
        <Button type="submit" look="main" size="small" disabled={sending.off}>
          {names[kind]}
        </Button>
        <Button look="quiet" size="small" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </form>
  );
}

// The two ways, one of which opens its form below. The keyboard goes back to the button on cancel.
function Ways({
  runId,
  step,
  kinds,
  onStarted,
}: {
  readonly runId: string;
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
            {names[kind]}
          </Button>
        ))}
      </div>
      {open === null ? null : (
        <NoteForm
          key={open}
          runId={runId}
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
  return (
    <Ways
      key={`${run.runId} ${stepId}`}
      runId={run.runId}
      step={step}
      kinds={kinds}
      onStarted={(runId) => onPlace({ page: "compare", runId })}
    />
  );
}

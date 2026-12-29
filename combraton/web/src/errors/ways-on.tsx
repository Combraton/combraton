// The ways on after a check or a review that proved nothing, each with what it does said beside it.
import {
  isChatCard,
  showSentence,
  type Step,
  stepsAfter,
  stoppedHalfway,
  type Workflow,
} from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { Button } from "../parts/button.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { NoteField, useRedoNote } from "./redo-note.tsx";
import { couldNotStart } from "./trouble-words.ts";
import type { PauseActions } from "./use-pause-actions.ts";

function Way({
  title,
  about,
  children,
}: {
  readonly title: string;
  readonly about: string;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t py-2.5 first:border-t-0 last:pb-0">
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="font-semibold">{title}</p>
        <p className="text-muted-foreground">{about}</p>
      </div>
      {children}
    </li>
  );
}

// The step that the arrow back of the drawing names. Without one the server looks for an agent.
function backTo({ steps, loops }: Workflow, stepId: string): Step | null {
  const to = loops.find(({ from }) => from === stepId)?.backTo;
  return steps.find(({ id }) => id === to) ?? null;
}

// The server gives a note to nobody else. The chat that the work began in is over by then.
const hasAgentBefore = (workflow: Workflow, stepId: string): boolean =>
  workflow.steps.some(
    (one) => one.kind === "agent" && stepsAfter(workflow, one.id).has(stepId) && !isChatCard(one),
  );

interface WaysProps {
  readonly run: RunView;
  readonly pause: Pause;
  readonly step: Step;
  /** What did not prove anything. */
  readonly unproved: "check" | "review";
  readonly actions: PauseActions;
}

// What the server puts under the words of the person.
function goesAlong({ output }: Pause, unproved: WaysProps["unproved"]): string | null {
  if (unproved === "review") return "What the review wants goes with it.";
  return output ? "The last lines go with it." : null;
}

function NoteBack({
  run,
  pause,
  step,
  unproved,
  actions,
  isMain,
}: WaysProps & { readonly isMain: boolean }) {
  const { note, setNote } = useRedoNote(run, pause);
  const to = backTo(run.workflow, step.id);
  const words = (note ?? "").trim();
  const send = async () => {
    if (await actions.goOn(true, words)) setNote(null);
  };
  const along = goesAlong(pause, unproved);
  return (
    <form
      {...savedAsTyped}
      className={`flex flex-col gap-2 pb-2.5 ${isMain ? "" : "border-t pt-2.5"}`}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p>
        Your note goes to {to === null ? `the agent before this ${unproved}` : null}
        {to === null ? null : <b className="font-semibold">“{showSentence(to.name)}”</b>}. Then this{" "}
        {unproved} runs again.
      </p>
      <NoteField
        note={note ?? ""}
        onNote={setNote}
        placeholder="What should be different this time?"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="submit"
          look={isMain ? "main" : "normal"}
          disabled={actions.off || words === ""}
        >
          Send it back with this note
        </Button>
        {along === null ? null : <span className="text-muted-foreground">{along}</span>}
      </div>
    </form>
  );
}

// Ending a run cannot be taken back, so it asks once.
function End({ actions }: Pick<WaysProps, "actions">) {
  const [isAsked, setAsked] = useState(false);
  return (
    <Way title="End the run" about="Nothing more runs. Finished steps and their files stay.">
      {isAsked ? (
        <div className="flex flex-wrap gap-2">
          <Button
            look="danger"
            size="small"
            disabled={actions.off}
            onClick={() => void actions.end()}
          >
            End it
          </Button>
          <Button look="quiet" size="small" onClick={() => setAsked(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <Button size="small" aria-label="End the run" onClick={() => setAsked(true)}>
          End
        </Button>
      )}
    </Way>
  );
}

// What the receipt says of a step that the run went past, as the server writes it there.
function saidOnReceipt({ why }: Pause, unproved: WaysProps["unproved"]): string {
  if (unproved === "review") return "that this review did not approve it";
  return stoppedHalfway(why)
    ? "that this check did not run to its end"
    : "that this check did not pass";
}

/** Sending it back, trying it again, going on without it, and ending the run. */
export function WaysOn(props: WaysProps) {
  const { run, pause, step, unproved, actions } = props;
  const has = (action: Pause["actions"][number]) => pause.actions.includes(action);
  // Where it never ran to its end no agent has anything to mend, so trying it again comes first.
  const againFirst = couldNotStart(pause) || stoppedHalfway(pause.why);
  const canNote = has("redo") && hasAgentBefore(run.workflow, step.id);
  const note = canNote ? <NoteBack {...props} isMain={!againFirst} /> : null;
  const again = has("redo") ? (
    <Way
      title={`Run the ${unproved} again`}
      about="On the files as they are now. No agent changes them before."
    >
      <Button
        look={againFirst ? "main" : "normal"}
        size="small"
        aria-label={`Run the ${unproved} again`}
        disabled={actions.off}
        onClick={() => void actions.goOn(true, "")}
      >
        Run again
      </Button>
    </Way>
  ) : null;
  const without = unproved === "check" ? "Go on without this proof" : "Go on without this approval";
  return (
    <div className="flex flex-col">
      {againFirst ? null : note}
      <ul className="flex flex-col border-t first:border-t-0">
        {again}
        {has("continue") ? (
          <Way
            title={without}
            about={`The run goes on. The receipt says ${saidOnReceipt(pause, unproved)}.`}
          >
            <Button
              size="small"
              aria-label={without}
              disabled={actions.off}
              onClick={() => void actions.goOn(false, "")}
            >
              Go on
            </Button>
          </Way>
        ) : null}
        {has("end") ? <End actions={actions} /> : null}
      </ul>
      {againFirst && note ? <div className="mt-2.5">{note}</div> : null}
    </div>
  );
}

import type { Step } from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { useSend } from "../use-send.ts";
import { RedoNote } from "./redo-note.tsx";
import { Choices, type Unproved } from "./trouble-choices.tsx";
import { couldNotStart, redoSentence } from "./trouble-words.ts";

type Asked = "nothing" | "note" | "end" | "command";

// Ending a run cannot be taken back, so it asks once and says what stays.
function AskToEnd({
  off,
  onEnd,
  onKeep,
}: {
  readonly off: boolean;
  readonly onEnd: () => void;
  readonly onKeep: () => void;
}) {
  return (
    <>
      <span className="text-sm">End this run? Finished steps and their files stay.</span>
      <Button look="danger" size="small" disabled={off} onClick={onEnd}>
        End it
      </Button>
      <Button look="quiet" size="small" onClick={onKeep}>
        Keep it
      </Button>
    </>
  );
}

// What did not pass, when a check or a review is what the run stands at.
function failedProof(pause: Pause, step: Step | undefined): Unproved | null {
  if (pause.why !== "checkFailed" && pause.why !== "loopLimit") return null;
  if (couldNotStart(pause)) return "check";
  return step?.kind === "check" || step?.kind === "review" ? step.kind : null;
}

// Where the note of another try goes, when that is not said under the field already.
function NoteGoes({ pause, unproved }: { readonly pause: Pause; readonly unproved: Unproved }) {
  if (!pause.actions.includes("redo") || couldNotStart(pause)) return null;
  return (
    <p className="w-full text-xs text-muted-foreground">
      Your note goes to the agent before this {unproved}. Then the {unproved} runs again.
    </p>
  );
}

// What the person has asked for and what the server said to it.
function useActions({ runId }: RunView) {
  const { continueRun, endRun } = useCalls();
  const sending = useSend();
  const [asked, setAsked] = useState<Asked>("nothing");
  const goOn = (redo: boolean, note: string) =>
    void sending.send(() => continueRun({ runId, redo, note }));
  const end = () => void sending.send(() => endRun({ runId }));
  return { sending, asked, setAsked, goOn, end, back: () => setAsked("nothing") };
}

/** The buttons of a paused run, and what some of them ask before they do it. */
export function TroubleActions({
  run,
  pause,
  projectId,
}: {
  readonly run: RunView;
  readonly pause: Pause;
  readonly projectId: string;
}) {
  const { openAgentSettings } = useHost();
  const { sending, asked, setAsked, goOn, end, back } = useActions(run);
  const step = run.workflow.steps.find((one) => one.id === pause.stepId);
  const unproved = failedProof(pause, step);
  const choose = {
    goOn: () => goOn(false, ""),
    redo: () => setAsked("note"),
    end: () => setAsked("end"),
    signIn: openAgentSettings,
    changeCommand: () => setAsked("command"),
    runAgain: () => goOn(true, ""),
  };
  const commandChanged = () => {
    back();
    goOn(false, "");
  };
  return (
    <div className={`flex flex-wrap items-center gap-2 ${asked === "note" ? "w-full" : ""}`}>
      {asked === "note" ? (
        <RedoNote
          effect={redoSentence(step)}
          off={sending.off}
          onRedo={(note) => goOn(true, note)}
          onCancel={back}
        />
      ) : asked === "end" ? (
        <AskToEnd off={sending.off} onEnd={end} onKeep={back} />
      ) : (
        <Choices pause={pause} unproved={unproved} off={sending.off} choose={choose} />
      )}
      {asked === "command" ? (
        <SetupQuestion projectId={projectId} onDone={commandChanged} onClose={back} />
      ) : null}
      {unproved && asked === "nothing" ? <NoteGoes pause={pause} unproved={unproved} /> : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </div>
  );
}

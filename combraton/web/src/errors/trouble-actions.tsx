import { goingOn, redoSentence } from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { RedoNote, useRedoNote } from "./redo-note.tsx";
import { Choices } from "./trouble-choices.tsx";
import type { PauseActions } from "./use-pause-actions.ts";

type Asked = "nothing" | "end" | "command";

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

interface ActionsProps {
  readonly run: RunView;
  readonly pause: Pause;
  readonly actions: PauseActions;
}

// The note stays when the server did not take it.
function WriteNote({ run, pause, actions }: ActionsProps) {
  const { note, setNote } = useRedoNote(run, pause);
  const redo = async () => {
    if (await actions.goOn(true, (note ?? "").trim())) setNote(null);
  };
  return (
    <RedoNote
      effect={redoSentence(run.workflow.steps, pause)}
      off={actions.off}
      note={note ?? ""}
      onNote={setNote}
      onRedo={() => void redo()}
      onCancel={() => setNote(null)}
    />
  );
}

/** The buttons of a run that is paused for anything but a judgement, and what some of them ask first. */
export function TroubleActions({
  run,
  pause,
  projectId,
  actions,
}: ActionsProps & { readonly projectId: string }) {
  const { openAgentSettings } = useHost();
  const [asked, setAsked] = useState<Asked>("nothing");
  const { note, setNote } = useRedoNote(run, pause);
  const { off } = actions;
  const back = () => setAsked("nothing");
  const goOn = () => void actions.goOn(false, "");
  const choose = {
    goOn,
    redo: () => setNote(""),
    end: () => setAsked("end"),
    openSettings: openAgentSettings,
    changeCommand: () => setAsked("command"),
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {note !== null ? (
        <WriteNote {...{ run, pause, actions }} />
      ) : asked === "end" ? (
        <AskToEnd off={off} onEnd={() => void actions.end()} onKeep={back} />
      ) : (
        <Choices
          {...{ run, pause, off, choose }}
          words={goingOn(run.workflow.steps, pause).label}
        />
      )}
      {asked === "command" ? (
        <SetupQuestion
          projectId={projectId}
          onDone={() => {
            back();
            goOn();
          }}
          onClose={back}
        />
      ) : null}
    </div>
  );
}

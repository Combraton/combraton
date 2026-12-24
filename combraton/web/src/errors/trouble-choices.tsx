import type { goingOn } from "@combraton/drawing";
import type { Pause } from "@combraton/drawing/views";

import { Button } from "../parts/button.tsx";
import { couldNotStart, triesAgain } from "./trouble-words.ts";

/** What each button of a paused run does. */
export interface Choose {
  readonly goOn: () => void;
  readonly redo: () => void;
  readonly end: () => void;
  readonly signIn: () => void;
  readonly changeCommand: () => void;
  /** Runs a check whose command never started once more. */
  readonly runAgain: () => void;
}

// The one button that is not an answer to the pause: it mends what stands in the way.
function mendOf(pause: Pause, going: Going, choose: Choose) {
  if (pause.why === "signedOut") return { words: "Sign in", run: choose.signIn, main: true };
  if (couldNotStart(pause) || (pause.why === "youStopped" && going.unproved === "check")) {
    return { words: "Run the check again", run: choose.runAgain, main: true };
  }
  // Only a command that ran and printed something is there to be changed.
  return pause.why === "prepareFailed" && pause.output !== null
    ? { words: "Change the command", run: choose.changeCommand, main: false }
    : null;
}

/** What going on is called here, and what it gives up. */
type Going = ReturnType<typeof goingOn>;

interface ChoicesProps {
  readonly pause: Pause;
  readonly going: Going;
  readonly off: boolean;
  readonly choose: Choose;
}

function Choice({
  words,
  main,
  off,
  onClick,
}: {
  readonly words: string;
  readonly main: boolean;
  readonly off: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Button look={main ? "main" : "normal"} size="small" disabled={off} onClick={onClick}>
      {words}
    </Button>
  );
}

/**
 * The buttons of a paused run, the next thing to do first and filled. Going on past a check or a
 * review says what is given up, and another try comes first.
 */
export function Choices({ pause, going, off, choose }: ChoicesProps) {
  const has = (action: Pause["actions"][number]) => pause.actions.includes(action);
  const mend = mendOf(pause, going, choose);
  const judged = going.unproved !== null && pause.why !== "youStopped";
  // Where a program is missing, installing it comes first, and the note to the agent second.
  const missing = couldNotStart(pause);
  const redoFirst = !missing && (judged || pause.why === "noResult");
  const redoEarly = missing || redoFirst;
  const redo = has("redo") ? (
    <Choice words="Redo with a note" main={redoFirst} off={off} onClick={choose.redo} />
  ) : null;
  return (
    <>
      {mend ? <Choice words={mend.words} main={mend.main} off={off} onClick={mend.run} /> : null}
      {redoEarly ? redo : null}
      {has("continue") ? (
        <Choice
          words={triesAgain(pause) ? "Try again" : going.label}
          main={!redoFirst && !mend?.main}
          off={off}
          onClick={choose.goOn}
        />
      ) : null}
      {redoEarly ? null : redo}
      {has("end") ? (
        <Button
          look={pause.why === "folderMissing" ? "main" : "quiet"}
          size="small"
          onClick={choose.end}
        >
          End the run
        </Button>
      ) : null}
    </>
  );
}

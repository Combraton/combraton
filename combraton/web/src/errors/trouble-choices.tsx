import type { Pause } from "@combraton/drawing/views";

import { Button } from "../parts/button.tsx";
import { couldNotStart } from "./trouble-words.ts";

/** A check or a review that did not pass, when that is what the run stands at. */
export type Unproved = "check" | "review";

const goOnWords = { check: "Go on without this proof", review: "Go on without this approval" };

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
function mendOf(pause: Pause, choose: Choose) {
  if (pause.why === "signedOut") return { words: "Sign in", run: choose.signIn, main: true };
  if (couldNotStart(pause)) {
    return { words: "Run the check again", run: choose.runAgain, main: true };
  }
  return pause.why === "prepareFailed"
    ? { words: "Change the command", run: choose.changeCommand, main: false }
    : null;
}

const goOnLabel = (pause: Pause, unproved: Unproved | null): string => {
  if (unproved) return goOnWords[unproved];
  return pause.why === "prepareFailed" ? "Try again" : "Continue";
};

interface ChoicesProps {
  readonly pause: Pause;
  readonly unproved: Unproved | null;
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
export function Choices({ pause, unproved, off, choose }: ChoicesProps) {
  const has = (action: Pause["actions"][number]) => pause.actions.includes(action);
  const mend = mendOf(pause, choose);
  const redoFirst = unproved !== null || pause.why === "noResult";
  const redo =
    has("redo") && !couldNotStart(pause) ? (
      <Choice words="Redo with a note" main={redoFirst} off={off} onClick={choose.redo} />
    ) : null;
  return (
    <>
      {mend ? <Choice words={mend.words} main={mend.main} off={off} onClick={mend.run} /> : null}
      {redoFirst ? redo : null}
      {has("continue") ? (
        <Choice
          words={goOnLabel(pause, unproved)}
          main={!redoFirst && !mend?.main}
          off={off}
          onClick={choose.goOn}
        />
      ) : null}
      {redoFirst ? null : redo}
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

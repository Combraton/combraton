import type { Pause, RunView } from "@combraton/drawing/views";

import { Button } from "../parts/button.tsx";
import { agentOf, triesAgain, worksWithKey } from "./trouble-words.ts";

/** What each button of a paused run does. */
export interface Choose {
  readonly goOn: () => void;
  readonly redo: () => void;
  readonly end: () => void;
  /** Where the person signs in to an agent or enters its key. */
  readonly openSettings: () => void;
  readonly changeCommand: () => void;
}

interface ChoicesProps {
  readonly run: RunView;
  readonly pause: Pause;
  /** What going on is called here. */
  readonly words: string;
  readonly off: boolean;
  readonly choose: Choose;
}

// The one button that is not an answer to the pause: it mends what stands in the way.
function mendOf({ run, pause, choose }: ChoicesProps) {
  if (pause.why === "signedOut") {
    const words = worksWithKey(agentOf(run, pause)) ? "Open the settings" : "Sign in";
    return { words, run: choose.openSettings, main: true };
  }
  // Only a command that ran and printed something is there to be changed.
  return pause.why === "prepareFailed" && pause.output !== null
    ? { words: "Change the command", run: choose.changeCommand, main: false }
    : null;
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

/** The buttons of a paused run, the next thing to do first and filled. */
export function Choices(props: ChoicesProps) {
  const { pause, words, off, choose } = props;
  const has = (action: Pause["actions"][number]) => pause.actions.includes(action);
  const mend = mendOf(props);
  // Without a result, going on would only ask for the same once more.
  const redoFirst = pause.why === "noResult";
  const redo = has("redo") ? (
    <Choice words="Redo with a note" main={redoFirst} off={off} onClick={choose.redo} />
  ) : null;
  return (
    <>
      {mend ? <Choice words={mend.words} main={mend.main} off={off} onClick={mend.run} /> : null}
      {redoFirst ? redo : null}
      {has("continue") ? (
        <Choice
          words={triesAgain(pause) ? "Try again" : words}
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

import type { StepView } from "@combraton/drawing/views";

import type { ChatProblem } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { problemSentence } from "./problem-sentence.ts";
import { type Go, LastFailure, WentWrong } from "./went-wrong.tsx";

// A review that did not approve has failed for the reason it gave, not for something in its chat.
const gaveItsReason = ({ line }: StepView) => line.startsWith("Not approved");

/** Whether the box about a failure says the line of the step, so that its head does not. */
export const isToldAsFailure = (view: StepView): boolean =>
  view.state === "failed" && view.line !== "" && !gaveItsReason(view);

/**
 * Why a step of an agent failed, in the words of the step, and the last thing that failed in its chat,
 * with the way there. The two are kept apart: the second is not always the reason of the first.
 */
export function Failure({
  view,
  problems,
  onGo,
}: {
  readonly view: StepView;
  readonly problems: readonly ChatProblem[];
  /** Shows the lines of the chat that went wrong. */
  readonly onGo: () => void;
}) {
  if (view.state !== "failed" || gaveItsReason(view)) return null;
  const last = problems.at(-1);
  const go: Go | null = last ? { words: "Go to it", to: onGo } : null;
  const sentence = last ? problemSentence(last) : null;
  if (view.line === "") {
    if (!last || !go || sentence === null) return null;
    return (
      <LastFailure sentence={sentence} output={last.output}>
        <Button size="small" onClick={go.to}>
          {go.words}
        </Button>
      </LastFailure>
    );
  }
  const same = sentence === view.line;
  return (
    <WentWrong sentence={view.line} output={(same && last?.output) || null} go={go}>
      {last && sentence !== null && !same ? (
        <LastFailure sentence={sentence} output={last.output} />
      ) : null}
    </WentWrong>
  );
}

// What a line of the run says, for the page and for the search, so that both know the same words.
import { byItself, inFolder, showCommand } from "@combraton/drawing";
import type { RunLogEvent } from "@combraton/drawing/views";

import { roundWords } from "../step/round-divider.tsx";

type Said = Exclude<RunLogEvent, { readonly type: "check" | "round" }>;

/** The sentence of a line that is neither a check nor a round. */
export function sentenceOf(event: Said): string {
  switch (event.type) {
    case "asked":
      return `Asked you: ${event.text}`;
    case "answered":
      return event.text;
    case "allowedByItself":
      return `${byItself} ${showCommand(event.command)} ${inFolder(event.folder)}`;
    case "note":
      return `Saved a note: ${event.text}`;
    case "undone":
      return `May only read, so its changes were put back: ${event.files.join(", ")}`;
    case "paused":
      return `Paused. ${event.text}`;
    case "continued":
      return `${event.redo ? "You let this step begin anew." : "You let the run go on."} ${event.note}`.trimEnd();
    case "ended":
      return endedWords(event.atLimit);
  }
}

/** Who ended the run: the person, or its schedule after so many minutes of work. */
function endedWords(atLimit: number | undefined): string {
  if (atLimit === undefined) return "You ended the run.";
  return `After ${atLimit} ${atLimit === 1 ? "minute" : "minutes"} of work the schedule ended the run.`;
}

/** How a check ended: the sentence on its card, or one word where the server sent none. */
export const howCheckEnded = ({ line, exitCode }: Extract<RunLogEvent, { type: "check" }>) =>
  line?.replace(/\.$/, "") ?? (exitCode === 0 ? "Passed" : "Failed");

/** What the log says of a command that ended, the same for a check and for an agent. */
export const ranWords = (command: string): string => `Ran ${command}`;

/** All that the search looks through in a line. */
export function wordsOf(event: RunLogEvent): string {
  if (event.type === "round") return roundWords(event);
  if (event.type !== "check") return sentenceOf(event);
  const { command, exitCode, output } = event;
  const code = exitCode === null ? "" : ` exit ${exitCode}`;
  return `${ranWords(command)}${code} ${howCheckEnded(event)}\n${output}`;
}

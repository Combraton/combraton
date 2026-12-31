import type { Shape } from "./rows.ts";
import { stepOrder } from "./step-order.ts";
import type { Pause, PathName } from "./views/run-view.ts";
import type { AgentId, Step } from "./workflow.ts";

/** How a sentence calls an agent. "unknown" is one that no drawing can use. */
export const agentNames: Readonly<Record<AgentId | "unknown", string>> = {
  claude: "Claude Code",
  codex: "Codex",
  minimax: "MiniMax",
  gemini: "Gemini",
  unknown: "Another agent",
};

/** How a sentence calls a path of a piece of work. */
export const thePath: Readonly<Record<PathName, string>> = {
  first: "the first path",
  second: "the new path",
};

/** Stands in the sentence of a finished run when an agent named something that it did not check. */
export const notAllChecked = "Not everything was checked.";

/** The same words with a capital first letter, to begin a sentence. */
export const capital = (words: string): string =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** Words that end a sentence. A name or a question in them may end it itself: no second sign. */
export const asSentence = (words: string): string =>
  /[.!?]["”]?$/.test(words) ? words : `${words}.`;

/** Names in a sentence: "A", "A and B" or "A, B and C". */
export const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * A text in quotes for the middle of a sentence. A very long one is cut. Curly quotes in it become straight
 * ones: a name with “ or ” could end ours and go on as if the rest were our own words.
 */
export function quoted(text: string): string {
  const line = text
    .slice(0, 200)
    .replace(/[“”„‟]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  return `“${line.length > 60 ? `${line.slice(0, 57)}...` : line}”`;
}

/** How a sentence names a step: by its name, or by its place in the drawing when it has none. */
export const called = ({ id, name }: Step, workflow: Shape): string =>
  name.trim() === "" ? `Step ${stepOrder(workflow).indexOf(id) + 1}` : quoted(name);

/** How many words a text has. A lone sign is no word, and neither is the number at the end of a name. */
export function countWords(text: string): number {
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  const numbered = words.length > 2 && /^\d+$/.test(words.at(-1) ?? "");
  return numbered ? words.length - 1 : words.length;
}

/** Whether a step was stopped in the middle of its work, by a person, the end of the run or the app. */
export const stoppedHalfway = (why: Pause["why"]): boolean =>
  why === "youStopped" || why === "runEnded" || why === "restarted";

/** The line of a step whose agent did not start, because it would be told more than the app can send. */
export const tooLongLine = "It did not start. What it would be told was too long.";

/** The line of a step that said nothing about what it did. */
export const withoutAWord = "Finished without a word about it";

/** What the button says that goes on after a pause. Past a failed check or review it says what is given up. */
export function goingOn(
  steps: readonly Pick<Step, "id" | "kind">[],
  { why, stepId }: Pick<Pause, "why" | "stepId">,
): { readonly unproved: "check" | "review" | null; readonly label: string } {
  const kind = steps.find(({ id }) => id === stepId)?.kind;
  // A check that was stopped halfway has ended too: going on does not run it again.
  const judged = why === "checkFailed" || why === "loopLimit";
  if (judged || (stoppedHalfway(why) && kind === "check")) {
    if (kind === "check") return { unproved: kind, label: "Go on without this proof" };
    if (kind === "review") return { unproved: kind, label: "Go on without this approval" };
  }
  return { unproved: null, label: "Continue" };
}

/** What another try of a step does, as it is said before the click. `null` for a question. */
export function redoSentence(
  steps: readonly Step[],
  pause: Pick<Pause, "why" | "stepId">,
): string | null {
  const step = steps.find(({ id }) => id === pause.stepId);
  if (step?.kind === "agent") {
    return step.files === "changes"
      ? "The files go back to how they were before this step. What you changed in the run's folder since then goes too."
      : "It only reads, so it runs again on the files as they are.";
  }
  if (step?.kind !== "check" && step?.kind !== "review") return null;
  // Only one that has given its answer sends a note to the agent before it.
  if (goingOn(steps, pause).unproved === null) return `The ${step.kind} runs again with your note.`;
  return `With a note, the agent before this ${step.kind} works on the files first. Without one, the ${step.kind} runs again on the files as they are.`;
}

/** What is said about a run that the person stopped themselves. */
export const youStopped = (stepName: string): string => asSentence(`You stopped “${stepName}”`);

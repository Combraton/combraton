import type { Pause } from "./views/run-view.ts";
import type { AgentId, Step } from "./workflow.ts";

/** How a sentence calls an agent. */
export const agentNames: Readonly<Record<AgentId, string>> = {
  claude: "Claude",
  codex: "Codex",
  minimax: "MiniMax",
  gemini: "Gemini",
};

/** A text in quotes for the middle of a sentence. A very long one is cut. */
export function quoted(text: string): string {
  const line = text.slice(0, 200).replace(/\s+/g, " ").trim();
  return `"${line.length > 60 ? `${line.slice(0, 57)}...` : line}"`;
}

/** How a sentence names a step: by its name, or by its place when it has none. */
export function called(step: Step, steps: readonly Step[]): string {
  return step.name.trim() === "" ? `Step ${steps.indexOf(step) + 1}` : quoted(step.name);
}

/** How many words a text has. A lone sign is no word, and neither is the number at the end of a name. */
export function countWords(text: string): number {
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  const numbered = words.length > 2 && /^\d+$/.test(words.at(-1) ?? "");
  return numbered ? words.length - 1 : words.length;
}

/** What the button says that goes on after a pause. Past a failed check or review it says what is given up. */
export function goingOn(
  steps: readonly Pick<Step, "id" | "kind">[],
  { why, stepId }: Pick<Pause, "why" | "stepId">,
): { readonly unproved: "check" | "review" | null; readonly label: string } {
  const kind = steps.find(({ id }) => id === stepId)?.kind;
  if (why === "checkFailed" || why === "loopLimit") {
    if (kind === "check") return { unproved: kind, label: "Go on without this proof" };
    if (kind === "review") return { unproved: kind, label: "Go on without this approval" };
  }
  return { unproved: null, label: "Continue" };
}

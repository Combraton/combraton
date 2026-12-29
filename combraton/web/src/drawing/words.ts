// The words a drawing shows, made from what is written in it.
import {
  agentNames,
  type Answer,
  fillText,
  isWriter,
  type Loop,
  type Step,
  timesAtMost,
  type Workflow,
} from "@combraton/drawing";
import type { LoopView, RunView, StepView, WorkView } from "@combraton/drawing/views";

import type { ReadyAgent } from "../host.ts";

/** A text of the drawing with its blanks filled. An empty blank shows its question in brackets. */
export function filled(
  text: string,
  { blanks }: Pick<Workflow, "blanks">,
  values: Readonly<Record<string, string>>,
): string {
  const shown = blanks.map(({ id, ask }) => {
    const value = Object.hasOwn(values, id) ? values[id] : undefined;
    return [id, value?.trim() ? value : `[${ask}]`] as const;
  });
  return fillText(text, Object.fromEntries(shown));
}

/**
 * The drawing with the blanks filled in what is shown just as written: the names of the steps, the
 * answers and the words of the arrows. Briefs, commands and questions are filled where they are shown.
 */
export function filledLabels(
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): Workflow {
  const fill = (text: string) => filled(text, workflow, values);
  const steps = workflow.steps.map((step): Step => {
    const name = fill(step.name);
    if (step.kind === "agent" || step.kind === "review") {
      return { ...step, name, gives: fill(step.gives) };
    }
    if (step.kind !== "question") return { ...step, name };
    const answers = step.answers.map((answer) => ({ ...answer, say: fill(answer.say) }));
    return { ...step, name, answers };
  });
  return { ...workflow, steps };
}

/**
 * Where a run would wait because the agent of a step is not ready, or `null`. Run stays on: the agent
 * can be ready by then. The chat that the work began in is done already.
 */
export function waitSentence(
  { workflow, values, startedFromChat }: WorkView,
  agents: readonly ReadyAgent[],
): string | null {
  // An empty list also means that the app has not looked for them yet.
  if (workflow === null || agents.length === 0) return null;
  for (const step of workflow.steps) {
    if (!("agent" in step) || step.id === startedFromChat?.stepId) continue;
    if (agents.some(({ agent }) => agent === step.agent)) continue;
    const name = filled(step.name, workflow, values);
    return `${agentNames[step.agent]} is not ready. The run will wait at “${name}”.`;
  }
  return null;
}

/** The first paragraph of a brief, which says what an agent is going to do, as one line. */
export const firstParagraph = (text: string): string =>
  (text.trim().split(/\n\s*\n/)[0] ?? "").replaceAll(/\s*\n\s*/g, " ");

/** A list in words: "a", "a or b", "a, b or c". */
function either(words: readonly string[]): string {
  const last = words.at(-1) ?? "";
  return words.length < 2 ? last : `${words.slice(0, -1).join(", ")} or ${last}`;
}

/** Where a question can lead: which answers go on, and which end the work. */
export function answersSentence(answers: readonly Answer[]): string {
  // In quotes, because an answer is often a sentence of its own.
  const quoted = (some: readonly Answer[]) => some.map(({ say }) => `“${say}”`);
  const goOn = quoted(answers.filter(({ then }) => then === "continue"));
  if (goOn.length === 0) return `The work goes to its end with ${either(quoted(answers))}.`;
  const end = quoted(answers.filter(({ then }) => then === "end"));
  return [
    `The work goes on with ${either(goOn)}.`,
    end.length > 0 ? `${either(end)} ends the work.` : null,
  ]
    .filter((sentence) => sentence !== null)
    .join(" ");
}

const wantsTogether = /\b(at the same time|in parallel|simultaneously|concurrently)\b/i;

/**
 * Why steps that change files wait for each other, or `null` where nobody would ask: the goal wants
 * them at the same time, or one waits only for the other, with nothing between the two.
 */
export function inTurnSentence({ steps }: Workflow, goal: string): string | null {
  const writers = steps.filter(isWriter);
  const isWriterId = (id: string) => writers.some((writer) => writer.id === id);
  const inARow = writers.some(({ after }) => after.length === 1 && after.every(isWriterId));
  if (writers.length < 2 || !(inARow || wantsTogether.test(goal))) return null;
  return "Steps that change files work one after the other, so that none overwrites the work of another.";
}

/** The words beside a loop: its name, why it goes back, and which round it is. */
export interface LoopWords {
  readonly title: string;
  /** The reason in short, for the eye. */
  readonly when: string;
  readonly why: string;
  readonly round: string;
  /** It has gone back at least once. */
  readonly gone: boolean;
}

/** What the lines of a drawing need of a run: how far its steps are, and its loops. */
export interface Progress {
  readonly steps: readonly Pick<StepView, "stepId" | "state">[];
  readonly loops: RunView["loops"];
}

/** What the run counts for a loop, once one of its two steps has started. */
export function loopNow(run: Progress | null, { from, backTo }: Loop): LoopView | undefined {
  const begun = run?.steps.some(
    ({ stepId, state }) => (stepId === from || stepId === backTo) && state !== "waiting",
  );
  return begun ? run?.loops.find((one) => one.from === from && one.backTo === backTo) : undefined;
}

/** `now` is what the run counts for the loop, and is missing until its first round is on. */
export function loopWords(from: Step | undefined, loop: Loop, now?: LoopView): LoopWords {
  const isReview = from?.kind === "review";
  return {
    title: isReview ? "Review loop" : "Check loop",
    when: isReview ? "if it finds problems" : "if it fails",
    why: isReview ? "Goes back if the review finds problems." : "Goes back if the check fails.",
    round: now ? `round ${now.round} of ${now.rounds}` : timesAtMost(loop.max),
    gone: (now?.round ?? 1) > 1,
  };
}

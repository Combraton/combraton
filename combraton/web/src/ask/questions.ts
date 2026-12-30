// What a person could ask here first. Every example fits this drawing and where it is now.
import { isWriter, type Step } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { isOver } from "../receipt/words.ts";
import { shownWorkflow, stepsOfNow } from "../work/reading.ts";

/** An example with what it is about, for its sign. */
export interface Question {
  readonly about: "question" | "command" | "gap" | "change";
  readonly text: string;
}

const nameOf = (steps: readonly Step[], stepId: string | undefined) =>
  steps.find(({ id }) => id === stepId)?.name;

function ofDraft(steps: readonly Step[]): readonly Question[] {
  const commands = steps.filter(({ kind }) => kind === "check").length;
  const which =
    commands === 1
      ? "Which command runs on my computer, and what does it do?"
      : "Which commands run on my computer, and what do they do?";
  const writer = steps.find(isWriter);
  return [
    { about: "question", text: "What will happen when I press Run?" },
    ...(commands > 0 ? [{ about: "command", text: which } as const] : []),
    { about: "gap", text: "What could this workflow miss?" },
    ...(writer
      ? [{ about: "change", text: `Let a test be written before “${writer.name}”` } as const]
      : []),
  ];
}

function ofRun(run: RunView, steps: readonly Step[]): readonly Question[] {
  const failed = nameOf(steps, run.steps.find(({ state }) => state === "failed")?.stepId);
  const works = nameOf(steps, stepsOfNow(run).works[0]?.stepId);
  const why = failed ? [{ about: "question", text: `Why did “${failed}” fail?` } as const] : [];
  if (isOver(run)) {
    return [
      { about: "question", text: "What came out of this run?" },
      ...why,
      { about: "gap", text: "What did nobody check?" },
      { about: "change", text: "What should the next run do in another way?" },
    ];
  }
  return [
    { about: "question", text: "What happens now, and what comes after it?" },
    ...why,
    ...(works ? [{ about: "question", text: `What did “${works}” find so far?` } as const] : []),
    { about: "gap", text: "What is not checked yet?" },
  ];
}

/** The examples for a piece of work, or none while its drawing is not there. */
export function questionsFor(work: WorkView, run: RunView | null): readonly Question[] {
  const steps = shownWorkflow(work, run)?.steps ?? [];
  if (run !== null) return ofRun(run, steps);
  if (work.state === "couldNotDraw") {
    return [{ about: "question", text: "Why could it not be drawn?" }];
  }
  return steps.length === 0 ? [] : ofDraft(steps);
}

const numbers =
  "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );

/** The heading over the examples: "Ask about all seven steps at once". */
export function askAbout(work: WorkView, run: RunView | null): string {
  const count = shownWorkflow(work, run)?.steps.length ?? 0;
  if (count < 2) return "Ask about this workflow";
  if (count === 2) return "Ask about both steps at once";
  return `Ask about all ${numbers[count - 2] ?? count} steps at once`;
}

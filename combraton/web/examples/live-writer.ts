// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- Plain examples with no Effect runtime.
// The agent of an example that writes the missing words of one step, as the real server lets one.
import { isWrittenTwice, putWrittenWords, type Step } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";

const brief =
  "Read what the steps before hand on. Say in plain words what has to change, and name the file and the line. If something is not clear, say so. Do not change anything else.";

// Only what is missing, as the server takes it.
function written(step: Step): Step {
  const name = step.name.trim() === "" ? "Do the next part" : step.name;
  if (step.kind === "check") return { ...step, name, command: step.command.trim() || "npm test" };
  if (step.kind === "question") {
    const answers = [
      { say: "Go on", then: "continue" },
      { say: "Stop here", then: "end" },
    ] as const;
    const question = step.question.trim() || "Is this good enough to go on?";
    return { ...step, name, question, answers: step.answers.length < 2 ? answers : step.answers };
  }
  return { ...step, name, brief: step.brief.trim() || brief };
}

/** How long it takes. A test puts a moment of its own here. */
export const writer = {
  isReady: () => new Promise<unknown>((resolve) => setTimeout(resolve, 1500)),
};

/** Lets the agent write this step, while everything else can be changed. */
export function writesStep(
  now: () => WorkView,
  change: (next: Partial<WorkView>) => void,
  stepId: string,
): void {
  const before = now().workflow?.steps.find(({ id }) => id === stepId);
  if (!before) return;
  const startedAt = new Date().toISOString();
  const by = { agent: "claude", chatId: "drawing-chat", startedAt } as const;
  change({ drawnBy: { ...by, isDrawing: true, mends: { stepId, before } } });
  void writer.isReady().then(() => {
    const { workflow, drawnBy } = now();
    const step = workflow?.steps.find(({ id }) => id === stepId);
    if (!drawnBy?.isDrawing || drawnBy.startedAt !== startedAt || !workflow || !step) return;
    const after = written(before);
    const isIn = !isWrittenTwice(step, { before, after });
    change({
      workflow: isIn ? putWrittenWords(workflow, { before, after }) : workflow,
      lastChange: `Claude Code wrote what “${after.name}” is told, ${isIn ? "because you asked." : "and so did you. Say in the step which one stays."}`,
      drawnBy: { ...by, isDrawing: false, mends: { stepId, before, after, isIn } },
    });
  });
}

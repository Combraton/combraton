// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- Plain examples with no Effect runtime.
// The agent of an example that writes the missing words of one step, as the real server lets one.
import {
  fieldsInSentence,
  putWrittenWords,
  type Step,
  wordsNotIn,
  wordsTwice,
  wordsWritten,
} from "@combraton/drawing";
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
  const gives = step.gives.trim() || "what has to change";
  return { ...step, name, brief: step.brief.trim() || brief, gives };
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
    const twice = wordsTwice(step, { before, after });
    const isIn = twice.length === 0;
    const who = `“${step.name || after.name}”`;
    change({
      workflow: putWrittenWords(workflow, { before, after }),
      lastChange: isIn
        ? `Claude Code wrote ${fieldsInSentence(wordsWritten({ before, after }), who)}, because you asked.`
        : `Claude Code and you both wrote ${fieldsInSentence(twice, who)}. Say in the step whose words stay.`,
      drawnBy: { ...by, isDrawing: false, mends: { stepId, before, after, isIn } },
    });
  });
}

// The fields of a work in which the words of the agent wait beside those of the person.
function waitingIn({ workflow, drawnBy }: WorkView) {
  const { before, after, isIn } = drawnBy?.mends ?? {};
  const step = workflow?.steps.find(({ id }) => id === before?.id);
  return step && before && after && isIn === false
    ? { step, fields: wordsNotIn(step, { before, after }) }
    : null;
}

/** What is new once the person has decided on the words, or needs the agent no more. */
export function decided(work: WorkView): Partial<WorkView> {
  const { mends: _decided, ...drawnBy } = work.drawnBy!;
  const waiting = waitingIn(work);
  const kept =
    waiting && waiting.fields.length > 0
      ? `You kept your own words for ${fieldsInSentence(waiting.fields, `“${waiting.step.name}”`)}.`
      : work.lastChange;
  return { lastChange: kept, drawnBy: { ...drawnBy, isDrawing: false } };
}

/** Whether the person has taken all the words that waited. */
export const isTaken = (work: WorkView): boolean => waitingIn(work)?.fields.length === 0;

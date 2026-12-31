// The rule about what cannot be taken back.
import { fillText } from "../blanks.ts";
import { askBefore } from "../mend.ts";
import { stepsBefore } from "../order.ts";
import { LONGEST_COMMAND, riskyCommand } from "../risky-command.ts";
import { tellsRisk } from "../risky-order.ts";
import { asSentence, called } from "../words.ts";
import type { QuestionStep, Step, Workflow } from "../workflow.ts";
import { at, type Rule } from "./rule.ts";

const MOST_REMEMBERED = 200;
// Most texts stay the same from one edit to the next, and reading a very long one takes a while.
function remember(isRisky: (text: string) => boolean): (text: string) => boolean {
  const answers = new Map<string, boolean>();
  return (text) => {
    const answer = answers.get(text) ?? isRisky(text);
    if (answers.size >= MOST_REMEMBERED) answers.clear();
    answers.set(text, answer);
    return answer;
  };
}
const riskyText = remember(tellsRisk);
const riskyLine = remember(riskyCommand);

// Why a step is risky, or `null`. A review only reads, whatever its brief says.
function riskOf(step: Step, examples: Readonly<Record<string, string>>): string | null {
  if (step.kind === "check") {
    const { command } = step;
    const long = command.length > LONGEST_COMMAND;
    return riskyLine(long ? command : fillText(command, examples, LONGEST_COMMAND))
      ? "can publish, deploy, send or delete something"
      : null;
  }
  return step.kind === "agent" && riskyText(`${step.name}\n${step.brief}`)
    ? "tells an agent to publish, deploy, push or delete something"
    : null;
}

const canStop = ({ answers }: QuestionStep) => answers.some(({ then }) => then === "end");

// For each step: whether a loop does it again without asking the person again.
function repeatedUnasked({ steps, loops }: Workflow): (step: Step) => boolean {
  if (loops.length === 0) return () => false;
  const before = new Map(steps.map(({ id }) => [id, new Set([id])]));
  for (const [id, earlier] of stepsBefore({ steps })) {
    for (const other of earlier) before.get(id)?.add(other);
  }
  const isRepeated = (id: string, from: string, backTo: string) =>
    before.get(from)?.has(id) === true && before.get(id)?.has(backTo) === true;
  return ({ id, after }) =>
    loops.some(
      ({ from, backTo }) =>
        isRepeated(id, from, backTo) && !after.some((asked) => isRepeated(asked, from, backTo)),
    );
}

/** 13. Nothing is published, deployed or deleted before the person said yes. */
export const askBeforeRisk: Rule = {
  number: 13,
  sentence:
    "A command that publishes, deploys, sends something to another computer or deletes comes straight after a question to the person, which has at least one answer that ends the work. So does an agent step whose brief tells the agent to publish, deploy, push or delete something outside the project folder. When a loop repeats such a step, the question is in the repeated part too, so that the person is asked every time.",
  check: (workflow) => {
    const { steps, blanks } = workflow;
    const examples = Object.fromEntries(blanks.map(({ id, example }) => [id, example]));
    const questions = new Map(
      steps.flatMap((step) => (step.kind === "question" ? [[step.id, step] as const] : [])),
    );
    const isUnasked = repeatedUnasked(workflow);
    return steps.flatMap((step) => {
      const what = riskOf(step, examples);
      if (what === null) return [];
      const name = `${called(step, workflow)} ${what}`;
      const mend = () => askBefore(workflow, step);
      const asked = step.after.flatMap((id) => questions.get(id) ?? []);
      if (asked.length === 0 || asked.length < step.after.length) {
        return [at(step, `${name}, so a question to you must come right before it.`, mend)];
      }
      if (!asked.every(canStop)) {
        const text = `${name}, so the question right before it needs an answer that ends the work.`;
        return [at(step, text, mend)];
      }
      if (!isUnasked(step)) return [];
      const text = `${asSentence(name)} A loop repeats it, but you are asked only once. The question must be in the repeated part too.`;
      return [at(step, text)];
    });
  },
};

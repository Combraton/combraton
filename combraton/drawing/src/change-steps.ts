import { describeLoopChanges, sendsBack } from "./change-loops.ts";
import { doing, type Drawings, isOnlyOne, type Pair, type Said, say } from "./change-words.ts";
import { effortName } from "./effort-name.ts";
import { modelName } from "./model-name.ts";
import { stepsBefore } from "./order.ts";
import { agentNames, capital, quoted } from "./words.ts";
import {
  type AgentStep,
  type Answer,
  givesUp,
  type ReviewStep,
  type Step,
  type Workflow,
} from "./workflow.ts";

// Where a question stands: before the step that waits for it, or at the end.
function whenAsked(step: Step, workflow: Workflow): string {
  const next = workflow.steps.find((other) => other.after.includes(step.id));
  return next ? `before ${quoted(next.name)} starts` : "at the end";
}

// "The tests now run at the end". After the end there are only questions.
function checkRuns(step: Step, workflow: Workflow, when: "now" | "no longer"): string {
  const { who } = doing(step, workflow);
  const before = stepsBefore(workflow);
  const later = workflow.steps.filter((other) => before.get(other.id)?.has(step.id));
  const end = later.every(({ kind }) => kind === "question") ? " at the end" : "";
  return `${capital(who)} ${when} ${who === "the tests" ? "run" : "runs"}${end}`;
}

function gone(step: Step, workflow: Workflow): Said {
  switch (step.kind) {
    case "question":
      return say(90, `You are no longer asked ${whenAsked(step, workflow)}`);
    case "check":
      return say(80, checkRuns(step, workflow, "no longer"), true);
    case "review":
    case "agent": {
      const agent = agentNames[step.agent];
      if (step.kind === "review" && isOnlyOne(step, workflow)) {
        return say(70, `${agent} no longer checks the work`);
      }
      return say(step.kind === "review" ? 70 : 50, `${agent} no longer does ${quoted(step.name)}`);
    }
  }
}

function added(step: Step, workflow: Workflow): Said {
  switch (step.kind) {
    case "question":
      return say(85, `You are now asked ${whenAsked(step, workflow)}`);
    case "check":
      return say(75, `${checkRuns(step, workflow, "now")}${sendsBack(step, "the work", workflow)}`);
    case "review":
    case "agent": {
      const agent = agentNames[step.agent];
      if (step.kind === "review" && isOnlyOne(step, workflow)) {
        return say(70, `${agent} now checks the work${sendsBack(step, "it", workflow)}`);
      }
      const more = sendsBack(step, "the work", workflow);
      return say(
        step.kind === "review" ? 70 : 50,
        `${agent} now also does ${quoted(step.name)}${more}`,
      );
    }
  }
}

type Worked = AgentStep | ReviewStep;

// "the model Claude Opus 5.6 and the effort High". An effort that only went with its model is not told.
function newModel(old: Worked, step: Worked): string | null {
  const said: string[] = [];
  if (old.model !== step.model) {
    const { model } = step;
    said.push(model === undefined ? "its usual model" : `the model ${modelName(model)}`);
  }
  if (old.effort !== step.effort) {
    if (step.effort !== undefined) said.push(`the effort ${effortName(step.effort)}`);
    else if (said.length === 0) said.push("its usual effort");
  }
  return said.length === 0 ? null : said.join(" and ");
}

// What an agent does differently in the same step.
function agentChanges([old, step]: Pair, { before, after }: Drawings): readonly Said[] {
  if (old.kind !== "agent" && old.kind !== "review") return [];
  if (step.kind !== "agent" && step.kind !== "review") return [];
  const name = quoted(step.name);
  const said: Said[] = [];
  if (old.files !== step.files) {
    const files = step.files === "changes" ? "may now change files" : "now only reads files";
    said.push(say(62, `${name} ${files}`));
  }
  if (old.agent !== step.agent) {
    const plain = isOnlyOne(old, before) && isOnlyOne(step, after) && old.files === step.files;
    const does = (plain ? doing(step, after).does : null) ?? `does ${name}`;
    said.push(say(60, `${agentNames[step.agent]} now ${does} instead of ${agentNames[old.agent]}`));
  } else {
    const uses = newModel(old, step);
    if (uses !== null) said.push(say(35, `${name} now has ${uses}`));
  }
  if (old.brief.trim() !== step.brief.trim()) {
    said.push(say(40, `${agentNames[step.agent]} now gets a different task in ${name}`));
  }
  if (old.gives.trim() !== step.gives.trim()) {
    said.push(say(38, `${name} now hands on ${quoted(step.gives)}`));
  }
  return said;
}

function commandChanges([old, step]: Pair, { after }: Drawings): readonly Said[] {
  if (old.kind !== "check" || step.kind !== "check") return [];
  if (old.command.trim() === step.command.trim()) return [];
  const { who } = doing(step, after);
  const use = who === "the tests" ? "use" : "uses";
  return [say(52, `${capital(who)} now ${use} the command ${quoted(step.command)}`, true)];
}

// Each answer that goes, comes or does something else. An "end" where no answer goes on ends nothing.
function answerChanges(name: string, old: readonly Answer[], now: readonly Answer[]) {
  const isIn = (answers: readonly Answer[]) => (answer: Answer) =>
    answers.some(({ say: words }) => words === answer.say);
  const [wasThere, isThere] = [isIn(old), isIn(now)];
  const gone = old
    .filter((answer) => !isThere(answer))
    .map((answer) => {
      const ended = givesUp(old, answer);
      const did = ended ? "ended the work" : "let the work go on";
      return say(
        ended ? 88 : 57,
        `At ${name} you can no longer choose ${quoted(answer.say)}, which ${did}`,
      );
    });
  const others = now.flatMap((answer): readonly Said[] => {
    const ends = givesUp(now, answer);
    const does = ends ? "ends the work" : "lets the work go on";
    if (!wasThere(answer)) {
      return [say(46, `At ${name} you can now choose ${quoted(answer.say)}, which ${does}`)];
    }
    const same = old.filter((other) => other.say === answer.say);
    if (same.some((other) => givesUp(old, other) === ends)) return [];
    return [say(58, `At ${name}, ${quoted(answer.say)} now ${does}`)];
  });
  const words = (answers: readonly Answer[]) => answers.map((answer) => quoted(answer.say));
  const order = words(now.filter(wasThere)).join(" or ");
  if (order === words(old.filter(isThere)).join(" or ")) return [...gone, ...others];
  const inOrder = `At ${name} the answers now stand in another order: ${words(now).join(" or ")}`;
  return [...gone, ...others, say(30, inOrder)];
}

function questionChanges([old, step]: Pair): readonly Said[] {
  if (old.kind !== "question" || step.kind !== "question") return [];
  const isOther = old.question.trim() !== step.question.trim();
  return [
    ...(isOther ? [say(45, `You are now asked ${quoted(step.question)}`)] : []),
    ...answerChanges(quoted(step.name), old.answers, step.answers),
  ];
}

/** What is different in the steps themselves and in the loops, but not in their order. */
export function describeStepChanges(drawings: Drawings): readonly Said[] {
  const { before, after, pairs } = drawings;
  const known = new Set(pairs.flat());
  return [
    ...before.steps.filter((step) => !known.has(step)).map((step) => gone(step, before)),
    ...after.steps.filter((step) => !known.has(step)).map((step) => added(step, after)),
    ...pairs.flatMap((pair) => [
      ...agentChanges(pair, drawings),
      ...commandChanges(pair, drawings),
      ...questionChanges(pair),
    ]),
    ...describeLoopChanges(drawings),
  ];
}

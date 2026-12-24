import { capital, doing, type Drawings, isOnlyOne, type Pair, type Said } from "./change-words.ts";
import { stepsBefore } from "./order.ts";
import { agentNames, quoted } from "./words.ts";
import type { Loop, Step, Workflow } from "./workflow.ts";

const say = (weight: number, sentence: string, aboutProof = false): Said => ({
  weight,
  sentence,
  aboutProof,
});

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
      return say(75, checkRuns(step, workflow, "now"));
    case "review":
    case "agent": {
      const agent = agentNames[step.agent];
      if (step.kind === "review" && isOnlyOne(step, workflow)) {
        return say(70, `${agent} now checks the work`);
      }
      return say(step.kind === "review" ? 70 : 50, `${agent} now also does ${quoted(step.name)}`);
    }
  }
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
  } else if (old.model !== step.model) {
    const model = step.model === undefined ? "its usual model" : `the model ${step.model}`;
    said.push(say(35, `${agentNames[step.agent]} now uses ${model} for ${name}`));
  }
  if (old.brief.trim() !== step.brief.trim()) {
    said.push(say(40, `${agentNames[step.agent]} now gets a different task in ${name}`));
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

const answersOf = (step: Step) =>
  step.kind === "question" ? step.answers.map(({ say: words, then }) => `${then} ${words}`) : [];

function questionChanges([old, step]: Pair): readonly Said[] {
  if (old.kind !== "question" || step.kind !== "question") return [];
  const said: Said[] = [];
  if (old.question.trim() !== step.question.trim()) {
    said.push(say(45, `You are now asked ${quoted(step.question)}`));
  }
  if (answersOf(old).join("\n") !== answersOf(step).join("\n")) {
    const choices = step.answers.map((answer) => quoted(answer.say)).join(" or ");
    said.push(say(46, `At ${quoted(step.name)} you can now choose ${choices || "nothing"}`));
  }
  return said;
}

const times = (max: number) => (max === 1 ? "at most once" : `at most ${max} times`);

// How a sentence calls the step that sends the work back.
function sender(step: Step, { steps }: Workflow): string {
  const onlyReview =
    step.kind === "review" && steps.filter(({ kind }) => kind === "review").length < 2;
  return onlyReview ? "The review" : quoted(step.name);
}

// What is different in the loops between steps that are in both drawings.
function loopChanges({ before, after, pairs }: Drawings): readonly Said[] {
  const oldStep = (id: string) => pairs.find(([, step]) => step.id === id)?.[0].id;
  const newStep = (id: string) => pairs.find(([step]) => step.id === id)?.[1];
  const goesFrom = (loop: Loop, id: string | undefined) => loop.from === id;
  const now = after.loops.flatMap((loop): Said[] => {
    const from = pairs.find(([, step]) => step.id === loop.from)?.[1];
    const to = pairs.find(([, step]) => step.id === loop.backTo)?.[1];
    if (!from || !to) return [];
    const old = before.loops.filter((other) => goesFrom(other, oldStep(from.id)));
    const same = old.find((other) => other.backTo === oldStep(to.id));
    const who = sender(from, after);
    if (same?.max === loop.max) return [];
    if (same) return [say(55, `${who} now goes back ${times(loop.max)}`)];
    if (old.length > 0) return [say(55, `${who} now goes back to ${quoted(to.name)}`)];
    return [say(55, `${who} can now send the work back, ${times(loop.max)}`)];
  });
  const gone = before.loops.flatMap((loop): Said[] => {
    const [from, to] = [newStep(loop.from), newStep(loop.backTo)];
    if (!from || !to || after.loops.some((other) => goesFrom(other, from.id))) return [];
    return [say(55, `${sender(from, after)} no longer sends the work back`)];
  });
  return [...now, ...gone];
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
    ...loopChanges(drawings),
  ];
}

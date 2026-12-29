// Small steps with short names, and random drawings made of them, the same ones in each run of the tests.
import type { Answer, Loop, QuestionStep, Step, Workflow } from "../src/workflow.ts";

type After = readonly string[];
/** A step that changes files, named by its id. */
export const agent = (id: string, after: After, brief = `Do ${id}.`): Step => ({
  kind: "agent",
  id,
  name: id,
  agent: "claude",
  files: "changes",
  brief,
  gives: "the work",
  after,
});
/** A step that judges the work, named by its id. */
export const review = (id: string, after: After, brief = `Judge ${id}.`): Step => ({
  kind: "review",
  id,
  name: id,
  agent: "codex",
  files: "reads",
  brief,
  gives: "a verdict",
  after,
});
/** A step that runs a command, named by its id. */
export const check = (id: string, after: After, command = `run ${id}`): Step => ({
  kind: "check",
  id,
  name: id,
  command,
  after,
});
const yes: readonly Answer[] = [{ say: "Yes", then: "continue" }];
/** A question to the person, named by its id, with the one answer "Yes" when no others are given. */
export const question = (
  id: string,
  after: After,
  text = `${id}?`,
  answers = yes,
): QuestionStep => ({
  kind: "question",
  id,
  name: id,
  question: text,
  answers,
  after,
});
/** A drawing of these steps, with the same words around them each time. */
export const drawing = (steps: readonly Step[], loops: readonly Loop[] = []): Workflow => ({
  format: "combraton.workflow/1",
  name: "Mend it",
  summary: "It is mended.",
  useWhen: "It broke.",
  blanks: [],
  steps,
  loops,
});

/** The same numbers in each run of the tests. */
const makeRandom = (seed: number) => {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 48271) >>> 0) % 2147483647;
    return state / 2147483647;
  };
  return {
    chance: (much: number) => next() < much,
    below: (most: number) => Math.floor(next() * most),
  };
};
type Random = ReturnType<typeof makeRandom>;

const afterSome = (random: Random, before: readonly Step[]) =>
  before.filter(() => random.chance(0.4)).map(({ id }) => id);
const loopsOf = (random: Random, steps: readonly Step[]): readonly Loop[] =>
  steps.flatMap(({ id }, place) =>
    place > 0 && random.chance(0.3)
      ? [{ from: id, backTo: steps[random.below(place)]?.id ?? "", max: 1 + random.below(3) }]
      : [],
  );
const answersOf = (random: Random): readonly Answer[] =>
  ["Yes", "No", "Later"]
    .filter(() => random.chance(0.6))
    .map((say) => ({ say, then: random.chance(0.5) ? "continue" : "end" }));

const stepOf = (random: Random, id: string, before: readonly Step[], text: string): Step => {
  const after = afterSome(random, before);
  const kind = [agent, review, check][random.below(4)];
  return kind === undefined ? question(id, after, text, answersOf(random)) : kind(id, after, text);
};

/** A drawing of three to six steps. */
const drawnBy = (random: Random) => {
  const steps: Step[] = [];
  for (let at = 0; at < 3 + random.below(4); at += 1) {
    steps.push(stepOf(random, `s${at}`, steps, "old"));
  }
  return drawing(steps, loopsOf(random, steps));
};

/** Takes steps out, changes some, puts new ones in between and moves the arrows. */
const changedBy = (random: Random, { steps, loops }: Workflow, text: string) => {
  const next: Step[] = [];
  for (const step of steps) {
    if (random.chance(0.25)) next.push(stepOf(random, `${text}${next.length}`, next, text));
    if (random.chance(0.25)) continue;
    const after = step.after.filter((id) => next.some((one) => one.id === id));
    const kind = random.below(5);
    if (kind === 0) next.push(stepOf(random, step.id, next, text));
    else if (kind === 1) next.push({ ...step, after: afterSome(random, next) });
    else if (kind === 2 && step.kind === "question") {
      next.push({ ...step, after, answers: answersOf(random) });
    } else next.push({ ...step, after });
  }
  const isThere = (id: string) => next.some((step) => step.id === id);
  const same = loops.filter(({ from, backTo }) => isThere(from) && isThere(backTo));
  return drawing(next, random.chance(0.5) ? same : loopsOf(random, next));
};

/** Two versions of a drawing, the one of now, and the last step that has begun in it. */
export const madeBy = (seed: number) => {
  const random = makeRandom(seed * 7919);
  const from = drawnBy(random);
  const to = changedBy(random, from, "new");
  const now = random.chance(0.5) ? from : changedBy(random, from, "hand");
  const last = now.steps[random.below(now.steps.length)]?.id ?? "";
  return { from, to, now, last: random.chance(0.8) ? last : null, isBack: random.chance(0.3) };
};

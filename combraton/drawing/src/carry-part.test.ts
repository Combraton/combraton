// A part of a change must never be worse than the drawing of now, nor than the whole change.
import { describe, expect, it } from "vite-plus/test";

import { carryOver } from "./carry-over.ts";
import { stepsBefore } from "./order.ts";
import type { Loop, Step, Workflow } from "./workflow.ts";

type After = readonly string[];
const agent = (id: string, after: After, brief = `Do ${id}.`): Step => ({
  kind: "agent",
  id,
  name: id,
  agent: "claude",
  files: "changes",
  brief,
  gives: "the work",
  after,
});
const review = (id: string, after: After, brief = `Judge ${id}.`): Step => ({
  kind: "review",
  id,
  name: id,
  agent: "codex",
  files: "reads",
  brief,
  gives: "a verdict",
  after,
});
const check = (id: string, after: After, command = `run ${id}`): Step => ({
  kind: "check",
  id,
  name: id,
  command,
  after,
});
const question = (id: string, after: After, text = `${id}?`): Step => ({
  kind: "question",
  id,
  name: id,
  question: text,
  answers: [{ say: "Yes", then: "continue" }],
  after,
});
const drawing = (steps: readonly Step[], loops: readonly Loop[] = []): Workflow => ({
  format: "combraton.workflow/1",
  name: "Mend it",
  summary: "It is mended.",
  useWhen: "It broke.",
  blanks: [],
  steps,
  loops,
});
const isGuard = ({ kind }: Step) => kind !== "agent";

const now = drawing([
  agent("build", []),
  review("review", ["build"]),
  check("tests", ["review"]),
  question("decide", ["tests"]),
]);
const [build, looks, tests, decide] = now.steps as [Step, Step, Step, Step];
const part = (to: Workflow, begun: readonly string[], from = now) =>
  carryOver({ from, to, now: from, begun, isBack: false });

describe("the part of a change that can still be done", () => {
  it("keeps the check and the question when what takes their place is left out", () => {
    const to = drawing([
      build,
      review("review", ["build"], "Look for slow code too."),
      check("new tests", ["review"]),
      question("new decide", ["new tests"]),
    ]);
    const { workflow, left } = part(to, ["build", "review"]);
    expect(workflow).toEqual(now);
    expect(left.map(({ stepId, what }) => `${stepId} ${what}`).toSorted()).toEqual([
      "decide removed",
      "new decide added",
      "new tests added",
      "review changed",
      "tests removed",
    ]);
    expect(left.find(({ stepId }) => stepId === "tests")?.why).toBe(
      "“tests” stays as it is, because what takes its place may be left out.",
    );
  });

  const otherReview = review("review", ["build"], "Another one.");
  it.each<[string, readonly Step[], (readonly Loop[])?]>([
    ["only a step that goes is left over", [build, otherReview, question("decide", ["review"])]],
    [
      "a check becomes the work of an agent",
      [build, otherReview, agent("tests", ["review"]), decide],
    ],
    ["a way back is taken away", [build, otherReview, tests, decide], []],
    [
      "a check moves behind the question",
      [build, otherReview, question("decide", ["review"]), check("tests", ["decide"])],
    ],
    [
      "a check gets weaker, and a new one is left out",
      [
        build,
        otherReview,
        check("tests", ["review"], "true"),
        check("all tests", ["review"]),
        decide,
      ],
    ],
    [
      "a new agent works, and what looks at it is left out",
      [
        build,
        review("review", ["build", "docs"], "The docs too."),
        tests,
        decide,
        agent("docs", ["build"]),
      ],
    ],
  ])("is nothing when %s", (_name, steps, loops) => {
    const back = [{ from: "tests", backTo: "build", max: 2 }];
    const from = drawing(now.steps, back);
    const { workflow, left } = part(drawing(steps, loops ?? back), ["build", "review"], from);
    expect(workflow).toEqual(from);
    expect(left.length).toBeGreaterThan(0);
  });

  it("still does what stands for itself", () => {
    const all = check("tests", ["review"], "run all");
    const lint = check("lint", ["decide"]);
    const { workflow, left } = part(drawing([build, otherReview, all, decide, lint]), [
      "build",
      "review",
    ]);
    expect(workflow.steps).toEqual([build, looks, all, decide, lint]);
    expect(left).toMatchObject([{ stepId: "review", what: "changed" }]);
  });

  it("keeps the questions to the person as they were, and only adds new ones", () => {
    const blank = (id: string, ask: string) => ({ id, ask, example: "" });
    const asking = check("tests", ["review"], "run {{what}}");
    const from = { ...drawing([build, looks, asking, decide]), blanks: [blank("what", "What?")] };
    const to = {
      ...drawing([
        build,
        otherReview,
        asking,
        question("decide", ["tests"], "Is {{it}} and {{what}} good?"),
      ]),
      blanks: [blank("what", "Which server?"), blank("it", "It?")],
    };
    expect(part(to, ["build", "review"], from).workflow.blanks).toEqual([
      blank("what", "What?"),
      blank("it", "It?"),
    ]);
  });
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
const kinds = [agent, review, check, question];

const afterSome = (random: Random, before: readonly Step[]) =>
  before.filter(() => random.chance(0.4)).map(({ id }) => id);
const loopsOf = (random: Random, steps: readonly Step[]): readonly Loop[] =>
  steps.flatMap(({ id }, place) =>
    place > 0 && random.chance(0.3)
      ? [{ from: id, backTo: steps[random.below(place)]?.id ?? "", max: 1 + random.below(3) }]
      : [],
  );
const stepOf = (random: Random, id: string, before: readonly Step[], text: string) =>
  (kinds[random.below(4)] ?? check)(id, afterSome(random, before), text);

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
    else next.push({ ...step, after });
  }
  const isThere = (id: string) => next.some((step) => step.id === id);
  const same = loops.filter(({ from, backTo }) => isThere(from) && isThere(backTo));
  return drawing(next, random.chance(0.5) ? same : loopsOf(random, next));
};

const hasAll = (all: ReadonlySet<string> | undefined, some: ReadonlySet<string> | undefined) =>
  [...(some ?? [])].every((id) => all?.has(id));

/** What is wrong with a part, in the words of this test. */
function worse(result: Workflow, present: Workflow, whole: Workflow): readonly string[] {
  const [got, was, wanted] = [result, present, whole].map(stepsBefore);
  const find = ({ steps }: Workflow, id: string) => steps.find((step) => step.id === id);
  const lost = present.steps.filter(({ id, kind }) => find(result, id)?.kind !== kind);
  const ways = present.loops.filter(
    (old) =>
      !result.loops.some(
        ({ from, backTo, max }) => from === old.from && backTo === old.backTo && max >= old.max,
      ),
  );
  const early = result.steps.filter(
    ({ id }) => !hasAll(got?.get(id), was?.get(id)) && !hasAll(got?.get(id), wanted?.get(id)),
  );
  const isNew = (step: Step) => JSON.stringify(find(present, step.id)) !== JSON.stringify(step);
  const alone = result.steps
    .filter(isNew)
    .filter(({ id }) =>
      whole.steps.some(
        (guard) => isGuard(guard) && wanted?.get(guard.id)?.has(id) && !got?.get(guard.id)?.has(id),
      ),
    );
  return [
    ...lost.map(({ id }) => `${id} is lost`),
    ...ways.map(({ from }) => `a way back of ${from} is lost`),
    ...early.map(({ id }) => `${id} starts too early`),
    ...alone.map(({ id }) => `nobody looks at ${id}`),
  ];
}

it("is never worse than the drawing of now or the whole, in 4,000 random drawings", () => {
  let [parts, withSomething] = [0, 0];
  for (let seed = 1; seed <= 4000; seed += 1) {
    const random = makeRandom(seed * 7919);
    const from = drawnBy(random);
    const to = changedBy(random, from, "new");
    const present = random.chance(0.5) ? from : changedBy(random, from, "hand");
    const before = stepsBefore(present);
    const last = present.steps[random.below(present.steps.length)]?.id ?? "";
    const begun = random.chance(0.8) ? [...(before.get(last) ?? []), last] : [];
    const isBack = random.chance(0.3);
    const { workflow, left } = carryOver({ from, to, now: present, begun, isBack });
    if (left.length === 0) continue;
    parts += 1;
    if (JSON.stringify(workflow.steps) !== JSON.stringify(present.steps)) withSomething += 1;
    expect(worse(workflow, present, to), `drawing ${seed}`).toEqual([]);
    const guards = [workflow, present].map(({ steps }) => steps.filter(isGuard).length);
    expect(guards[0], `drawing ${seed}`).toBeGreaterThanOrEqual(guards[1] ?? 0);
  }
  // Otherwise this test would look at nothing.
  expect(parts).toBeGreaterThan(1000);
  expect(withSomething).toBeGreaterThan(200);
});

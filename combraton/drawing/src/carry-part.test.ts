// A part of a change must never be worse than the drawing of now, nor than the whole change.
import { describe, expect, it } from "vite-plus/test";

import { agent, check, drawing, madeBy, question, review } from "../test/random-drawings.ts";
import { carryOver } from "./carry-over.ts";
import { isGuard, stepsBefore } from "./order.ts";
import type { Loop, Step, Workflow } from "./workflow.ts";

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
    const { from, to, now: present, last, isBack } = madeBy(seed);
    const begun = last === null ? [] : [...(stepsBefore(present).get(last) ?? []), last];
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

// A change that goes onto another drawing than the one it was made on, forward and back again.
import { describe, expect, it } from "vite-plus/test";

import { carryOver } from "./carry-over.ts";
import { describeChanges } from "./change.ts";
import type { Step, Workflow } from "./workflow.ts";

const check = (id: string, after: readonly string[], command = `run ${id}`): Step => ({
  kind: "check",
  id,
  name: id,
  command,
  after,
});
const drawing = (steps: readonly Step[], more: Partial<Workflow> = {}): Workflow => ({
  format: "combraton.workflow/1",
  name: "Mend it",
  summary: "It is mended.",
  useWhen: "It broke.",
  blanks: [],
  steps,
  loops: [],
  ...more,
});
const ids = ({ steps }: Workflow) => steps.map(({ id }) => id);
const why = (left: readonly { readonly why: string }[]) => left.map((one) => one.why);

const now = drawing([check("a", []), check("b", ["a"]), check("c", ["b"])]);
const ahead = { from: now, now, isBack: false };

describe("a change that goes onto the drawing it was made on", () => {
  it("gives just what was wanted, also its order and its words", () => {
    const to = drawing([check("b", []), check("a", ["b"])], { summary: "Other words." });
    expect(carryOver({ ...ahead, to, begun: [] })).toEqual({ workflow: to, left: [] });
  });

  it("leaves out what has begun, and does the rest", () => {
    const to = drawing([
      check("a", [], "other"),
      check("b", ["a"], "other"),
      check("c", ["b"]),
      check("d", ["c"]),
    ]);
    const { workflow, left } = carryOver({ ...ahead, to, begun: ["a"] });
    expect(why(left)).toEqual(["“a” has begun already, so it stays as it is."]);
    expect(workflow.steps).toEqual([now.steps[0], ...to.steps.slice(1)]);
  });

  it("keeps the old words over the drawing when only a part is done", () => {
    const to = drawing([check("a", [], "x"), check("b", ["a"], "x"), check("c", ["b"])], {
      summary: "All of it is different.",
    });
    expect(carryOver({ ...ahead, to, begun: ["a"] }).workflow.summary).toBe(now.summary);
  });
});

describe("what hangs on a step that stays", () => {
  it("stays out too, when it is new and comes after nothing else", () => {
    const to = drawing([
      check("a", [], "other"),
      check("b", ["a"]),
      check("c", ["b"]),
      check("look", ["a"]),
      check("again", ["look"]),
    ]);
    const { workflow, left } = carryOver({ ...ahead, to, begun: ["a"] });
    expect(workflow).toEqual(now);
    expect(why(left)).toEqual([
      "“a” has begun already, so it stays as it is.",
      "“look” only comes after “a”, which stays as it is.",
      "“again” needs a step that is not there.",
    ]);
  });

  it("keeps a step that was to go, when one that has begun comes after it", () => {
    const to = drawing([check("a", []), check("c", ["a"])]);
    const { workflow, left } = carryOver({ ...ahead, to, begun: ["c"] });
    expect(workflow).toEqual(now);
    expect(left).toEqual([
      expect.objectContaining({ stepId: "c", what: "changed" }),
      { stepId: "b", name: "b", what: "removed", why: "“b” stays, because “c” needs it." },
    ]);
  });

  it("counts the loops of a step as a part of it", () => {
    const loops = [{ from: "c", backTo: "a", max: 2 }];
    const to = { ...now, loops };
    expect(carryOver({ ...ahead, to, begun: ["a"] }).workflow).toEqual(to);
    const stays = carryOver({ ...ahead, to, begun: ["a", "c"] });
    expect(stays.workflow.loops).toEqual([]);
    expect(stays.left.map(({ stepId }) => stepId)).toEqual(["c"]);
  });
});

describe("a change that is taken back", () => {
  const applied = drawing([check("a", []), check("b", ["a"], "new"), check("d", ["b"])]);
  const back = (present: Workflow, begun: readonly string[] = []) =>
    carryOver({ from: applied, to: now, now: present, begun, isBack: true });

  it("gives the drawing from before when nothing happened since", () => {
    expect(back(applied)).toEqual({ workflow: now, left: [] });
  });

  it("does not undo what came after it", () => {
    const since = drawing([
      check("a", [], "by hand"),
      check("b", ["a"], "by hand"),
      check("d", ["b"]),
      check("e", ["a"]),
    ]);
    const { workflow, left } = back(since);
    expect(ids(workflow)).toEqual(["a", "b", "c", "d", "e"]);
    expect(workflow.steps[1]).toEqual(since.steps[1]);
    expect(workflow.steps[2]).toEqual(now.steps[2]);
    // It is only a part, so the check that came with the change does not go.
    expect(why(left)).toEqual([
      "“b” was changed since, so it stays as it is now.",
      "“d” stays as it is, because what takes its place may be left out.",
    ]);
  });

  it("keeps a new step that another one builds on by now", () => {
    const since = drawing([...applied.steps, check("mine", ["d"])]);
    const { workflow, left } = back(since);
    expect(ids(workflow)).toContain("d");
    expect(why(left)).toEqual(["“d” stays, because “mine” needs it."]);
  });

  it("leaves nothing to do when it was all put back by hand", () => {
    expect(back(now)).toEqual({ workflow: now, left: [] });
  });

  it("brings back the question that a step needs, with a part of it too", () => {
    const blanks = [{ id: "what", ask: "What?", example: "it" }];
    const first = drawing([check("a", []), check("b", ["a"], "npm {{what}}")], { blanks });
    const then = drawing([check("a", [], "x"), check("b", ["a"], "npm test")]);
    const { workflow } = carryOver({
      from: then,
      to: first,
      now: then,
      begun: ["a"],
      isBack: true,
    });
    expect(workflow.blanks).toEqual(blanks);
  });
});

it("says every change in a sentence of its own", () => {
  const to = drawing([check("a", []), check("b", ["a"], "other"), check("d", ["b"])]);
  expect(describeChanges(now, to)).toEqual([
    "“c” no longer runs at the end.",
    "“d” now runs at the end.",
    "“b” now uses the command “other”.",
  ]);
  expect(describeChanges(now, now)).toEqual([]);
});

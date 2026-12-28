// What may still change in a drawing, and how the events of a run are read after a change.
import { describe, expect, it } from "@effect/vitest";

import {
  allowedForRun,
  hasBegun,
  type RunEvent,
  type RunInput,
  type WholeCommand,
} from "../src/index.ts";
import { nextMove } from "../src/next-move.ts";
import { changedAfterStart, withPlan } from "../src/plan.ts";
import { agent, check, checked, did, numbered, question, runOf, unhappy } from "./drawings.ts";
import { changed, drawingOf, historyOf } from "./plan-kit.ts";

const files = { folder: "/runs/run-1", ref: "point" };
const [aStarted, aEnded] = did("a") as [RunEvent, RunEvent];
const starting: RunEvent = {
  type: "stepStarting",
  stepId: "a",
  round: 1,
  again: false,
  filesBefore: files,
  chatId: null,
};
const back: RunEvent = { type: "sentBack", from: "b", to: "a", round: 2, note: "Once more" };
const paused: RunEvent = { type: "paused", stepId: "a", why: "signedOut", text: "Sign in" };
const goesOn = (redo: boolean, note = ""): RunEvent => ({
  type: "continued",
  stepId: "a",
  redo,
  note,
});
const reused: Partial<RunInput> = {
  reused: [{ stepId: "a", result: "Did a", said: "", chatId: null }],
};

describe("a step has begun", () => {
  const steps = [agent("a"), agent("b", ["a"])];
  it.each<[string, boolean, Partial<RunInput>, readonly RunEvent[]]>([
    ["not when nothing happened", false, {}, []],
    ["not when it could not even start", false, {}, [paused]],
    ["not when it shall try that again", false, {}, [paused, goesOn(true)]],
    ["when its agent is about to start", true, {}, [starting]],
    ["when its start failed and it shall try again", true, {}, [starting, paused, goesOn(true)]],
    ["when it works", true, {}, [aStarted]],
    ["when it is done", true, {}, [aStarted, aEnded]],
    ["when the work was sent back to it", true, {}, [aStarted, aEnded, back]],
    ["when the person wants it done anew", true, {}, [aStarted, paused, goesOn(true)]],
    ["when its result was taken over", true, reused, []],
    ["when the work was sent back to one that was taken over", true, reused, [...did("b"), back]],
  ])("%s", (_, begun, more, events) => {
    expect(hasBegun(historyOf(runOf(steps, [], more), ...events), "a")).toBe(begun);
  });

  it("not when the drawing does not have it", () => {
    expect(hasBegun(historyOf(runOf(steps)), "z")).toBe(false);
  });
});

describe("a new drawing leaves alone what has begun", () => {
  const loop = { from: "t", backTo: "a", max: 2 };
  const steps = [agent("a"), check("t", ["a"], "npm test"), agent("b", ["t"])];
  const history = historyOf(runOf(steps, [loop]), ...did("a"), ...checked("t", 0));
  const [a, t, b] = steps as [(typeof steps)[0], (typeof steps)[1], (typeof steps)[2]];
  const of = (next: readonly (typeof steps)[number][], loops = [loop]) =>
    changedAfterStart(history, drawingOf(history.input, next, loops))?.id ?? null;

  it.each([
    ["other words", [{ ...agent("a"), brief: "Other" }, t, b], [loop], "a"],
    ["another command", [a, check("t", ["a"], "true"), b], [loop], "t"],
    ["no longer there", [t, b], [loop], "a"],
    ["another place", [a, agent("new", ["a"]), check("t", ["new"], "npm test"), b], [loop], "t"],
    ["its arrow back may be used more often", [a, t, b], [{ ...loop, max: 9 }], "t"],
    ["no arrow back any more", [a, t, b], [], "t"],
  ] as const)("%s", (_, next, loops, id) => {
    expect(of(next, [...loops])).toBe(id);
  });

  it("but what has not begun can change, and lead back to what has", () => {
    expect(of([a, t])).toBeNull();
    expect(of([a, t, { ...agent("b", ["new"]), brief: "Other" }, agent("new", ["t"])])).toBeNull();
    const later = check("later", ["b"], "npm test");
    const loops = [loop, { from: "later", backTo: "a", max: 1 }];
    expect(of([a, t, b, later], loops)).toBeNull();
  });
});

describe("the events of a run whose drawing changed", () => {
  const input = runOf([agent("a"), agent("b", ["a"])]);

  it("say which drawing holds, and by which event", () => {
    const third = agent("c", ["a"]);
    const history = historyOf(
      input,
      aStarted,
      changed("planChanged", input, [agent("a"), third], "Skip b"),
      aEnded,
    );
    expect(history.input.workflow.steps.map(({ id }) => id)).toEqual(["a", "c"]);
    expect([...history.steps.keys()]).toEqual(["a", "c"]);
    expect(history).toMatchObject({ plan: 2, part: 1, over: false });
    // Every agent that starts after it is told, as with all that the person says.
    expect(history.said).toEqual([{ text: "Skip b", to: [] }]);
    expect(nextMove(history.input, history)).toEqual({ type: "work", stepIds: ["c"] });
  });

  it("open the run again after its end, but not after it was given up", () => {
    const more = [agent("a"), agent("b", ["a"]), agent("c", ["b"])];
    const events = [...did("a"), ...did("b"), { type: "finished" } as const];
    const history = historyOf(input, ...events, changed("wentOn", input, more));
    expect(history).toMatchObject({ plan: 6, part: 2, over: false, said: [] });
    expect(nextMove(history.input, history)).toEqual({ type: "work", stepIds: ["c"] });
    const last = [agent("last", ["c"]), ...more];
    const again = [...did("c"), { type: "finished" } as const, changed("wentOn", input, last)];
    expect(historyOf(input, ...events, changed("wentOn", input, more), ...again)).toMatchObject({
      plan: 10,
      part: 3,
    });
  });

  it("can go on from a pause at a step that is gone", () => {
    const history = historyOf(
      runOf([agent("a"), agent("z")]),
      paused,
      changed("planChanged", input, [agent("z")]),
      goesOn(false, "Only z"),
    );
    expect(history.paused).toBe(false);
    expect([...history.steps.keys()]).toEqual(["z"]);
    expect(history.said).toEqual([{ text: "Only z", to: [] }]);
  });

  it("send the work back as the drawing of that moment says", () => {
    const steps = [agent("a"), agent("b", ["a"]), agent("other")];
    const before = runOf(steps);
    const events = [...did("a"), ...did("other"), ...did("b", 1, unhappy), back] as const;
    // This one comes after "a" only from now on, so it was not done again then.
    const later = [...steps, agent("late", ["b", "other"])];
    const history = historyOf(before, ...events, changed("planChanged", before, later));
    expect(history.steps.get("other")?.finished).not.toBeNull();
    expect(history.steps.get("b")?.reason.how).toBe("again");
    expect(history.steps.get("late")?.reason.how).toBe("first");
  });
});

describe("what a second path kept for a step", () => {
  const from = { chatId: "chat-1", turn: "turn-1" };
  const given = {
    stepId: "b",
    changes: [
      { part: "brief", text: "My own words" },
      { part: "goal", text: "My goal" },
    ],
  } as const;
  const input = runOf([agent("a"), agent("b", ["a"])], [], {
    given,
    continueChats: [{ stepId: "b", from }],
  });
  const withB = (more: object) =>
    withPlan(input, drawingOf(input, [agent("a"), { ...agent("b", ["a"]), ...more }]));

  it("stays when the drawing says the same about it", () => {
    expect(withPlan(input, drawingOf(input, [...input.workflow.steps, agent("c")]))).toMatchObject({
      given,
      continueChats: [{ stepId: "b" }],
    });
  });

  it("goes where the person changed the drawing since", () => {
    expect(withB({ brief: "Newer words" })).toMatchObject({
      given: { stepId: "b", changes: [{ part: "goal" }] },
      continueChats: [{ stepId: "b" }],
    });
    // The other agent cannot go on in a copy of that chat.
    expect(withB({ agent: "codex" })).toMatchObject({ given, continueChats: [] });
  });
});

describe("what was allowed for the run", () => {
  const command: WholeCommand = { command: "npm ci", folder: "/runs/run-1", hasReason: false };
  const allows = (requestId: string): readonly RunEvent[] => [
    {
      type: "permissionAsked",
      requestId,
      stepId: "a",
      chatId: "chat",
      title: "May I?",
      detail: "npm ci",
      wholeCommand: command,
    },
    { type: "permissionAnswered", requestId, allowed: true, forRun: true },
  ];
  const input = runOf([question("q")]);
  const end = { type: "finished" } as const;
  const further = changed("wentOn", input, [question("q")]);
  const ids = (...events: readonly RunEvent[]) =>
    allowedForRun(numbered(events)).map(({ requestId }) => requestId);

  it("ends with the run, and does not come back when the person goes on", () => {
    expect(ids(...allows("one"), end)).toEqual([]);
    expect(ids(...allows("one"), end, further)).toEqual([]);
    expect(ids(...allows("one"), end, further, ...allows("two"))).toEqual(["two"]);
    expect(ids(...allows("one"), changed("planChanged", input, []))).toEqual(["one"]);
  });
});

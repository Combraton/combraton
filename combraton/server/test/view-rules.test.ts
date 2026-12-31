import type { RunView } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import type { RunRecord } from "../src/records.ts";
import { runView } from "../src/view.ts";
import {
  asks,
  checked,
  ended,
  failedOnce,
  numbered,
  paused,
  proved,
  reviewed,
  runRecord,
  sentBack,
  started,
  workflow,
} from "./examples.ts";

const viewOf = (events: readonly RunEvent[], run: Partial<RunRecord> = {}) =>
  runView(runRecord(run), numbered(events));

const provedSteps = (events: readonly RunEvent[]) =>
  viewOf(events)
    .steps.filter((step) => step.proved)
    .map(({ stepId }) => stepId);

describe("what counts as proved", () => {
  it("is only a command that passed", () => {
    expect(provedSteps(reviewed)).toEqual([]);
    expect(provedSteps([...reviewed, started("tests"), checked(1)])).toEqual([]);
    expect(provedSteps([...reviewed, started("tests"), checked(null)])).toEqual([]);
    expect(provedSteps([...reviewed, started("tests"), ended("tests")])).toEqual([]);
    expect(provedSteps(proved)).toEqual(["tests"]);
  });

  it("ends when the work before it is done again", () => {
    const question = { kind: "sendBack", note: "Not yet" } as const;
    const back = [
      ...proved,
      started("decide"),
      asks,
      { type: "answered", requestId: "request-2", stepId: "decide", answer: question } as const,
      sentBack("decide", 2, "Not yet"),
    ];
    expect(provedSteps(back)).toEqual([]);
    expect(viewOf([...back, started("build", 2)]).now).toBe(
      "You sent it back. Codex works on it again.",
    );
  });
});

describe("a check that did not pass", () => {
  it("says how its command ended, so that one that never ran is told apart", () => {
    const events = [...reviewed, started("tests"), checked(127), paused("checkFailed", "tests")];
    expect(viewOf(events).pause).toMatchObject({ exitCode: 127 });
    const stopped = [...reviewed, started("tests"), paused("youStopped", "tests")];
    expect(viewOf(stopped).pause).toMatchObject({ exitCode: null, output: null });
  });
});

describe("a loop that has used its rounds", () => {
  const refuses = { verdict: "sendBack", result: "A bird is missing" } as const;
  const twoBirds = ended("build", { said: "I drew two birds.", result: "Two birds" });

  it("shows what the review asks for and what the agent said last", () => {
    const pauseOf = (...events: readonly RunEvent[]) => viewOf(events).pause;
    const refused = [
      started("build"),
      twoBirds,
      started("review"),
      ended("review", { ...refuses, said: "I looked.", mustChange: "Draw two more." }),
      sentBack("review", 2),
      started("build", 2),
      ended("build", { said: "The goal says two, so I draw no third.", result: "Done" }, 2),
      started("review", 2),
      ended("review", { ...refuses, said: "I looked again.", mustChange: "Draw a third." }, 2),
    ];
    expect(pauseOf(...refused, paused("loopLimit", "review"))?.sides).toEqual([
      { title: "“Review the change” asks for this", text: "Draw a third." },
      { title: "“Mend the login” said last", text: "The goal says two, so I draw no third." },
    ]);
    expect(pauseOf(...refused, paused("youStopped", "review"))).not.toHaveProperty("sides");
  });

  it("shows only the words of the agent after a check, which has none", () => {
    const events = [started("build"), twoBirds, started("tests"), checked(1, "1 failed")];
    const { pause } = viewOf([...events, paused("loopLimit", "tests")]);
    expect(pause).toMatchObject({
      output: "1 failed",
      sides: [{ title: "“Mend the login” said last", text: "I drew two birds." }],
    });
  });
});

describe("a step that would be told too much", () => {
  const text = "“Mend the login” did not start. What it would be told has 130,000 letters.";
  const before: RunEvent = { type: "paused", stepId: "build", why: "agentFailed", text };
  const tooLong: RunEvent = { ...before, isTooLong: true };
  // Not "is": the card stays so when the person has made it shorter and not pressed Continue yet.
  const line = "It did not start. What it would be told was too long.";
  const buildOf = ({ steps }: RunView) => steps.find(({ stepId }) => stepId === "build");

  it("offers no note, which would make it longer, and its card is short", () => {
    const view = viewOf([tooLong]);
    expect([view.now, view.pause?.text]).toEqual([text, text]);
    expect(view.pause).toMatchObject({ isTooLong: true, actions: ["continue", "end"] });
    expect(buildOf(view)).toMatchObject({ state: "failed", line });
  });

  it("says so also on a card that had failed for something else before", () => {
    const failed: RunEvent = { ...before, text: "Codex ended with an error." };
    const goOn: RunEvent = { type: "continued", stepId: "build", redo: false, note: "" };
    const view = viewOf([started("build"), failed, goOn, tooLong]);
    expect(buildOf(view)).toMatchObject({ state: "failed", line });
  });

  it("stays as it was in a run from before the app kept this", () => {
    const view = viewOf([before]);
    expect(view.pause).toMatchObject({ actions: ["continue", "redo", "end"] });
    expect(view.pause).not.toHaveProperty("isTooLong");
    expect(buildOf(view)).toMatchObject({ state: "failed", line: text });
  });
});

describe("loops", () => {
  const roundsOf = (events: readonly RunEvent[]) => viewOf(events).loops.map(({ round }) => round);
  const twice = [...failedOnce, sentBack("tests", 2), started("build", 2)];

  it("count only their own ways back", () => {
    expect(viewOf([]).loops).toEqual([
      { from: "review", backTo: "build", round: 1, rounds: 3 },
      { from: "tests", backTo: "build", round: 1, rounds: 3 },
    ]);
    expect(roundsOf(twice)).toEqual([1, 2]);
  });

  it("start at 1 again when the person decides", () => {
    const stopped = [...twice, paused("youStopped", "build")];
    const redo = { type: "continued", stepId: "build", redo: true, note: "" } as const;
    expect(roundsOf([...stopped, redo])).toEqual([1, 1]);
    const atLimit = [
      ...failedOnce,
      sentBack("tests", 2),
      ...failedOnce,
      paused("loopLimit", "tests"),
    ];
    const mend = { type: "continued", stepId: "tests", redo: true, note: "Use UTC" } as const;
    const again = viewOf([...atLimit, mend, sentBack("tests", 3, "Use UTC"), started("build", 3)]);
    expect(again.loops.map(({ round }) => round)).toEqual([1, 1]);
    expect(again.now).toBe("You sent it back. Codex works on it again.");
  });

  it("count a way back of the review also after the person had it done again with a note", () => {
    const refused = (round: number) => ended("review", { verdict: "sendBack" }, round);
    const view = viewOf([
      ...reviewed.slice(0, 3),
      refused(1),
      sentBack("review", 2),
      started("build", 2),
      ended("build", {}, 2),
      paused("signedOut", "review"),
      { type: "continued", stepId: "review", redo: true, note: "Look at the tests too" },
      started("review", 2),
      refused(2),
      sentBack("review", 3),
      started("build", 3),
    ]);
    expect(view.now).toBe("The review sent it back. Codex works on it again, round 2 of 3.");
    expect(view.loops.map(({ round }) => round)).toEqual([2, 1]);
  });
});

describe("warnings", () => {
  const restarted = (round: number): RunEvent => ({
    type: "agentRestarted",
    stepId: "review",
    round,
    chatId: "chat-again",
  });

  it("stay on a step that ended well, until it starts again", () => {
    const events: readonly RunEvent[] = [
      ...reviewed.slice(0, 3),
      restarted(1),
      { type: "changesUndone", stepId: "review", files: ["a.ts", "b.ts"] },
      ended("review", { verdict: "sendBack" }),
    ];
    const reviewOf = (view: RunView) => view.steps.find(({ stepId }) => stepId === "review");
    expect(reviewOf(viewOf(events))).toMatchObject({
      chatId: "chat-again",
      warning:
        "The agent stopped halfway and was started again. It may only read. What it changed was undone: a.ts and b.ts.",
    });
    const files = ["a.ts", "b.ts", "c.ts", "d.ts"];
    const many = [
      ...events.slice(0, 4),
      { type: "changesUndone" as const, stepId: "review", files },
    ];
    expect(reviewOf(viewOf(many))?.warning).toMatch(/was undone: a\.ts, b\.ts and 2 more files\.$/);
    const again = [...events, sentBack("review", 2), started("build", 2), ended("build", {}, 2)];
    expect(reviewOf(viewOf([...again, started("review", 2)]))?.warning).toBeNull();
  });
});

describe("what the server itself says", () => {
  it("shows that the folder is not ready yet", () => {
    const view = viewOf([], { folder: null });
    expect([view.state, view.now]).toEqual([
      "running",
      "Getting a separate folder ready for this run.",
    ]);
  });

  it("pauses when the folder could not be prepared, with what the command printed", () => {
    const trouble = { why: "prepareFailed", text: "npm ci failed.", output: "ERESOLVE" } as const;
    expect(viewOf([], { folder: null, trouble })).toMatchObject({
      state: "paused",
      now: "npm ci failed.",
      pause: { ...trouble, stepId: null, exitCode: null, actions: ["continue", "end"] },
    });
  });

  it("ends a run that the runner never had", () => {
    const endedAt = "2026-12-24T11:00:00.000Z";
    const trouble = { why: "prepareFailed", text: "npm ci failed.", output: null } as const;
    expect(viewOf([], { folder: null, trouble, endedAt })).toMatchObject({
      state: "ended",
      pause: null,
      endedAt,
    });
  });
});

it("adds up the cost of all rounds, and does not guess one", () => {
  const events = [...failedOnce, sentBack("tests", 2), started("build", 2)];
  const view = viewOf([...events, ended("build", { cost: 0.5 }, 2)]);
  expect(view.steps.map(({ cost }) => cost)).toEqual([0.75, null, null, null]);
});

it("shows what a second path took over as done and not as proved", () => {
  const reused = ["build", "review", "tests"].map((stepId) => ({
    stepId,
    result: `${stepId} from before`,
    said: "",
    chatId: stepId === "tests" ? null : `old-${stepId}`,
  }));
  const { plan } = runRecord();
  const { steps } = viewOf([], { plan: { ...plan, reused } });
  expect(
    steps.map(({ state, reused: isReused, proved: isProved }) => [state, isReused, isProved]),
  ).toEqual([
    ["done", true, false],
    ["done", true, false],
    ["done", true, false],
    ["waiting", false, false],
  ]);
});

it("shows nothing of what only the runner needs", () => {
  const starting = {
    type: "stepStarting",
    stepId: "build",
    round: 1,
    again: false,
    filesBefore: { folder: "/runs/1", ref: "abc" },
    chatId: null,
  } as const;
  // But from now on nobody can change this step.
  expect(viewOf([starting])).toEqual({ ...viewOf([]), begun: ["build"] });
});

it("names everybody who works at the same time", () => {
  const readers = workflow.steps.map((step) =>
    step.id === "review" ? { ...step, after: [] } : step,
  );
  const { plan } = runRecord();
  const side = { plan: { ...plan, workflow: { ...workflow, steps: readers } } };
  expect(viewOf([started("build"), started("review")], side).now).toBe(
    "Codex and Claude Code work at the same time.",
  );
});

// What the page shows after the person went on, and what it says about proof.
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import { receiptOf } from "../src/receipt.ts";
import { nothingSeen, type RunRecord } from "../src/records.ts";
import { runView } from "../src/view.ts";
import { wentWrong } from "../src/went-wrong.ts";
import {
  asks,
  checked,
  ended,
  failedOnce,
  numbered,
  paused,
  reviewed,
  runRecord,
  started,
  workflow,
} from "./examples.ts";

const viewOf = (events: readonly RunEvent[], run: Partial<RunRecord> = {}) =>
  runView(runRecord(run), numbered(events));
const linesOf = (events: readonly RunEvent[], run: Partial<RunRecord> = {}) =>
  viewOf(events, run).steps.map(({ state, line }) => [state, line]);
const goOn = (stepId: string, redo = false): RunEvent => ({
  type: "continued",
  stepId,
  redo,
  note: "",
});
const finished: RunEvent = { type: "finished" };

describe("after a check that the person stopped", () => {
  const stopped = [...reviewed, started("tests"), checked(null), paused("youStopped", "tests")];
  const without = ["stopped", "Stopped, and you went on without it."];

  it("shows what the command had printed in its step alone, so no message can hold it", () => {
    const output = "Waits for the port\nYou stopped this command.";
    const events = [
      ...reviewed,
      started("tests"),
      checked(null, output),
      paused("youStopped", "tests"),
    ];
    const view = viewOf(events);
    // Telegram, the receipt, a branch and a pull request are written from these two.
    expect(view.pause).toMatchObject({ why: "youStopped", text: "This is why.", output: null });
    expect(linesOf(events)[2]).toEqual(["stopped", "You stopped it."]);
    const over = [...events, goOn("tests"), finished];
    const receipt = receiptOf(runRecord(), numbered(over), []);
    for (const told of [view, viewOf(over), receipt]) {
      expect(JSON.stringify(told)).not.toContain("the port");
    }
    expect(wentWrong(runRecord(), numbered(events))).toEqual(["“Login tests” was stopped once."]);
  });

  it("does not say that they stopped it when the end of the run did", () => {
    const text = "“Login tests” was stopped, because the run was ended.";
    const cut = { type: "paused", stepId: "tests", why: "runEnded", text } as const;
    const events: readonly RunEvent[] = [...reviewed, started("tests"), checked(null), cut];
    // Only for a moment, or longer when the app stops right there.
    expect(viewOf(events)).toMatchObject({ state: "paused", now: text });
    const over = [...events, { type: "ended" } as const];
    expect(linesOf(over)[2]).toEqual(["stopped", "Stopped."]);
    expect(wentWrong(runRecord(), numbered(over))).toEqual(["“Login tests” was stopped once."]);
  });

  it("going on leaves it stopped, also when the next step is at work", () => {
    const view = viewOf([...stopped, goOn("tests")]);
    expect(view.now).toBe("The next step starts.");
    expect(linesOf([...stopped, goOn("tests")]).slice(2)).toEqual([
      without,
      ["waiting", "Starts next"],
    ]);
    const asking = [...stopped, goOn("tests"), started("decide"), asks];
    expect(linesOf(asking).slice(2)).toEqual([without, ["needsYou", "Keep this work?"]]);
  });

  it("doing it again shows it at work", () => {
    const again = [...stopped, goOn("tests", true)];
    expect(linesOf(again).slice(2)).toEqual([
      ["waiting", "Starts next"],
      ["waiting", "Waits for the check"],
    ]);
    expect(linesOf([...again, started("tests", 2)])[2]).toEqual(["working", "Runs npm test"]);
  });
});

describe("a command that was at work when the app stopped", () => {
  const text = "The app was stopped while this command ran. It may have done its work.";
  const again = "The app was stopped while this command ran, and it was started again.";
  const cutOff = [
    ...reviewed,
    started("tests"),
    checked(null, text),
    { ...paused("restarted", "tests"), text } as RunEvent,
  ];
  const testsOf = (events: readonly RunEvent[]) => viewOf(events).steps[2];
  const receipt = (events: readonly RunEvent[]) => receiptOf(runRecord(), numbered(events), []);

  it("pauses the run, and the card and the receipt say why, also when the person goes on", () => {
    const view = viewOf(cutOff);
    expect([view.state, view.now]).toEqual(["paused", text]);
    expect(view.pause?.actions).toEqual(["continue", "redo", "end"]);
    expect(testsOf(cutOff)).toMatchObject({ state: "stopped", line: "Stopped.", warning: text });
    const without = [...cutOff, goOn("tests"), finished];
    expect(testsOf(without)).toMatchObject({
      line: "Stopped, and you went on without it.",
      warning: text,
    });
    const said = `“Login tests” was stopped before its end. ${text}`;
    expect(receipt(cutOff).notProved).toContain(said);
    expect(receipt(without).notProved).toContain(said);
    expect(wentWrong(runRecord(), numbered(cutOff))).toEqual([
      "“Login tests” was cut off by a stop of the app once.",
    ]);
  });

  it("says that it ran twice when the person starts it again", () => {
    const passed = [...cutOff, goOn("tests", true), started("tests", 2), checked(0, "", 2)];
    expect(testsOf(passed)).toMatchObject({ state: "done", proved: true, warning: again });
    expect(receipt(passed).proved).toMatchObject([{ line: `The command passed. ${again}` }]);
  });

  it("says that it ran twice when it started again by itself", () => {
    const twice = [...reviewed, started("tests"), started("tests")];
    expect(testsOf(twice)).toMatchObject({ state: "working", warning: again });
    // Cut off a second time.
    const passed = [...twice, started("tests"), checked(0)];
    expect(testsOf(passed)).toMatchObject({ state: "done", proved: true, warning: again });
    expect(receipt(passed).proved).toMatchObject([{ line: `The command passed. ${again}` }]);
  });
});

it("an agent that was stopped works on", () => {
  const stopped = [started("build"), ended("build", { outcome: "stopped" })];
  const events = [...stopped, paused("youStopped", "build"), goOn("build")];
  expect(linesOf(events)[0]).toEqual(["working", "Working"]);
});

it("a check that failed and was let through holds nothing back", () => {
  const events = [...failedOnce, paused("loopLimit", "tests"), goOn("tests")];
  expect(linesOf(events).slice(2)).toEqual([
    ["failed", "1 of 38 tests failed."],
    ["waiting", "Starts next"],
  ]);
});

describe("a check from before the change", () => {
  const { plan } = runRecord();
  const [build, review, tests] = workflow.steps;
  if (build?.kind !== "agent" || review?.kind !== "review" || tests?.kind !== "check") {
    throw new Error("The drawing starts with an agent, a review and a check.");
  }
  const old = { ...tests, id: "old", name: "Old tests", after: [] };
  const planOf = (steps: typeof workflow.steps) => ({
    plan: { ...plan, workflow: { ...workflow, loops: [], steps } },
  });
  const ranOld: readonly RunEvent[] = [
    { ...started("tests"), stepId: "old" } as RunEvent,
    { ...checked(0), stepId: "old" } as RunEvent,
  ];

  it("proves nothing in the review, in the last sentence and in the receipt", () => {
    const run = planOf([old, { ...build, after: ["old"] }, review]);
    const events = [...ranOld, ...reviewed, finished];
    const view = viewOf(events, run);
    expect(view.now).toBe("Finished. No command checked the last change.");
    expect(view.steps[0]).toMatchObject({ proved: false, line: "Passed before the last change." });
    expect(view.steps[2]?.line).toBe("Approved, no command checked it");
    const receipt = receiptOf(runRecord(run), numbered(events), []);
    expect(receipt.proved).toEqual([]);
    expect(receipt.notProved).toEqual([
      "“Old tests” passed before the last change.",
      "An agent approved what “Mend the login” changed, but no command checked it.",
    ]);
  });

  it("is not named beside the one that came after the change", () => {
    const run = planOf([old, { ...build, after: ["old"] }, review, tests]);
    const events = [...ranOld, ...reviewed, started("tests"), checked(0), finished];
    const view = viewOf(events, run);
    expect(view.now).toBe("Finished. “Login tests” passed.");
    expect(view.steps[2]?.line).toBe("Approved: All good");
    expect(view.steps.map(({ proved }) => proved)).toEqual([false, false, false, true]);
  });

  it("still counts when the step after it changed nothing", () => {
    const run = planOf([old, { ...build, after: ["old"] }]);
    const events = [...ranOld, started("build"), ended("build"), finished];
    const view = viewOf(events, run);
    expect(view.now).toBe("Finished. “Old tests” passed.");
    expect(view.steps[0]).toMatchObject({ proved: true, line: "The command passed." });
    expect(receiptOf(runRecord(run), numbered(events), []).notProved).toEqual([]);
  });

  it("proves nothing either when somebody else changed the files", () => {
    const seen = nothingSeen;
    const events = [...reviewed, started("tests"), checked(0), finished];
    expect(viewOf(events, { seen: { ...seen, now: "files 1" } }).steps[2]?.proved).toBe(true);
    const other = { seen: { ...seen, now: "files 2" } };
    const view = viewOf(events, other);
    expect(view.now).toBe("Finished. No command checked the last change.");
    expect(view.steps[2]).toMatchObject({ proved: false, line: "Passed before the last change." });
    expect(receiptOf(runRecord(other), numbered(events), []).notProved).toContain(
      "“Login tests” passed before the last change.",
    );
  });
});

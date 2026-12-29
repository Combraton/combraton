// How long agents worked, in all their rounds and tries. A time that goes down looks wrong.
import type { RunView } from "@combraton/drawing/views";
import type { NumberedRunEvent, RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import { runView } from "../src/view.ts";
import {
  allowsForRun,
  ended,
  numbered,
  permission,
  runRecord,
  sentBack,
  started,
  workflow,
} from "./examples.ts";
import { madeUpRun } from "./made-up-run.ts";

const minute = 60_000;
const viewOf = (events: readonly RunEvent[]) => runView(runRecord(), numbered(events));
const workedOf = ({ steps }: RunView, stepId: string) =>
  steps.find((step) => step.stepId === stepId)?.worked;
/** The time on the clock at an event of `numbered`, which are a minute apart. */
const at = (event: number) =>
  `2026-12-24T${10 + Math.floor(event / 60)}:${String(event % 60).padStart(2, "0")}:00.000Z`;

const stop: readonly RunEvent[] = [
  ended("build", { outcome: "stopped", why: "youStopped" }),
  { type: "paused", stepId: "build", why: "youStopped", text: "You stopped this step." },
];
const goOn: RunEvent = { type: "continued", stepId: "build", redo: false, note: "" };

describe("how long the agent of a step worked", () => {
  it("is missing before it began, and counts from its start while it works", () => {
    expect(workedOf(viewOf([]), "build")).toBeUndefined();
    expect(workedOf(viewOf([started("build")]), "build")).toEqual({
      milliseconds: 0,
      since: at(1),
    });
  });

  it("stands still after Stop, and goes on from there after Continue", () => {
    const stopped = [started("build"), ...stop];
    expect(workedOf(viewOf(stopped), "build")).toEqual({ milliseconds: minute, since: null });
    // It waited one minute for the person, which nobody worked.
    const again = [...stopped, goOn];
    expect(workedOf(viewOf(again), "build")).toEqual({ milliseconds: minute, since: at(4) });
    expect(workedOf(viewOf([...again, started("build"), ended("build")]), "build")).toEqual({
      milliseconds: 3 * minute,
      since: null,
    });
  });

  it("keeps the first round while the step waits for the second, and counts both", () => {
    const back = [
      started("build"),
      ended("build"),
      started("review"),
      ended("review", { verdict: "sendBack" }),
      sentBack("review", 1),
    ];
    expect(workedOf(viewOf(back), "build")).toEqual({ milliseconds: minute, since: null });
    const second = [...back, started("build", 2), ended("build", {}, 2)];
    expect(workedOf(viewOf(second), "build")).toEqual({ milliseconds: 2 * minute, since: null });
  });

  it("stands still while the step waits for the person, and goes on after the answer", () => {
    const asks = [started("build"), permission];
    expect(workedOf(viewOf(asks), "build")).toEqual({ milliseconds: minute, since: null });
    // The answer came a minute after the question.
    const goesOn = [...asks, allowsForRun("request-1")];
    expect(workedOf(viewOf(goesOn), "build")).toEqual({ milliseconds: minute, since: at(3) });
    expect(workedOf(viewOf([...goesOn, ended("build")]), "build")).toEqual({
      milliseconds: 2 * minute,
      since: null,
    });
  });

  it("is not told of a command or a question", () => {
    expect(workedOf(viewOf([started("tests")]), "tests")).toBeUndefined();
  });

  it("is still a number when a saved time cannot be read, so that the run can be saved", () => {
    const events = numbered([started("build"), ended("build")]);
    for (const broken of [0, 1]) {
      const read = events.map((one, index) => (index === broken ? { ...one, at: "nothing" } : one));
      const worked = workedOf(runView(runRecord(), read), "build");
      expect(worked).toEqual({ milliseconds: 0, since: null });
    }
  });

  it("never goes down in a run, whatever happens in it", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const events = madeUpRun(workflow, seed).map((one, index): NumberedRunEvent => ({
        ...one,
        at: at(index),
      }));
      let before = 0;
      for (const [index, { at: now }] of events.entries()) {
        const { steps } = runView(runRecord(), events.slice(0, index + 1));
        const total = steps.reduce((sum, { worked }) => {
          const since = worked?.since ? Date.parse(now) - Date.parse(worked.since) : 0;
          return sum + (worked?.milliseconds ?? 0) + since;
        }, 0);
        expect([seed, index, total >= before]).toEqual([seed, index, true]);
        before = total;
      }
      expect(before).toBeGreaterThan(0);
    }
  });
});

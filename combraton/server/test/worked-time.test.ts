// How long agents worked, in all their rounds and tries. A time that goes down looks wrong.
import type { RunView } from "@combraton/drawing/views";
import type { NumberedRunEvent, RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import type { RunRecord } from "../src/records.ts";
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

const clock = (day: string, hour: number, minutes: number) =>
  `2026-12-${day}T${String(hour).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00.000Z`;
/** The view of events at these times. */
const viewAt = (
  events: readonly (readonly [at: string, event: RunEvent])[],
  change: Partial<RunRecord> = {},
) =>
  runView(
    runRecord(change),
    events.map(([at, event], index) => ({ number: index + 1, at, event })),
  );
/** Something that happens in the run and changes nothing of the time. */
const nothing: RunEvent = { type: "permissionTakenBack", requestId: "request-0" };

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

  it("counts no night in which the app was closed, and says from then on that it is not all", () => {
    const evening = [
      [clock("23", 18, 0), started("build")],
      [clock("23", 18, 5), permission],
      [clock("23", 18, 6), allowsForRun("request-1")],
      [clock("23", 18, 10), nothing],
    ] as const;
    const cutOff = ended("build", { outcome: "failed", why: "restarted" });
    const known = { milliseconds: 9 * minute, atLeast: true };
    const stopped = [...evening, [clock("24", 9, 0), cutOff]] as const;
    expect(workedOf(viewAt(stopped), "build")).toEqual({ ...known, since: null });
    // A second agent goes on from there, and its end is all of what it did.
    const again: RunEvent = { type: "agentRestarted", stepId: "build", round: 1, chatId: "chat-2" };
    const goesOn = [...evening, [clock("24", 9, 0), again]] as const;
    const since = clock("24", 9, 0);
    expect(workedOf(viewAt(goesOn), "build")).toEqual({ ...known, since });
    const over = viewAt([...goesOn, [clock("24", 9, 5), ended("build")]]);
    expect(workedOf(over, "build")).toEqual({
      milliseconds: 14 * minute,
      since: null,
      atLeast: true,
    });
  });

  it("counts no night for any of two agents that worked side by side", () => {
    const [build, ...others] = workflow.steps;
    const beside = { ...build!, id: "beside" };
    const both = { ...workflow, steps: [build!, beside, ...others] };
    const lost = { outcome: "failed", why: "restarted" } as const;
    const view = viewAt(
      [
        [clock("23", 18, 0), started("build")],
        [clock("23", 18, 1), started("beside")],
        [clock("23", 18, 10), nothing],
        [clock("24", 9, 0), ended("build", lost)],
        // The end of the first agent is no sign that the second one worked until then.
        [clock("24", 9, 1), ended("beside", lost)],
      ],
      { plan: { ...runRecord().plan, workflow: both } },
    );
    const known = { since: null, atLeast: true };
    expect(workedOf(view, "build")).toEqual({ milliseconds: 10 * minute, ...known });
    expect(workedOf(view, "beside")).toEqual({ milliseconds: 9 * minute, ...known });
  });

  it("counts neither of two nights when its agent says nothing between them", () => {
    const [build, ...others] = workflow.steps;
    const both = { ...workflow, steps: [build!, { ...build!, id: "beside" }, ...others] };
    const night = (day: string, hour: number, next: string) => ({
      appClosed: { from: clock(day, hour, 10), until: clock(next, 9, 0) },
    });
    const view = viewAt(
      [
        [clock("22", 18, 0), started("build")],
        [clock("22", 18, 10), nothing],
        // The next step begins on the day between, and tells of the night before.
        [
          clock("23", 9, 5),
          {
            type: "stepStarting",
            stepId: "beside",
            round: 1,
            again: false,
            filesBefore: { folder: "f", ref: "r" },
            chatId: null,
            ...night("22", 18, "23"),
          },
        ],
        [clock("23", 9, 6), started("beside")],
        [clock("23", 9, 10), ended("beside")],
        [clock("24", 9, 15), { ...ended("build"), ...night("23", 9, "24") }],
      ],
      { plan: { ...runRecord().plan, workflow: both } },
    );
    // Ten minutes on each of the first two days, and fifteen on the last.
    expect(workedOf(view, "build")).toEqual({
      milliseconds: 35 * minute,
      since: null,
      atLeast: true,
    });
  });

  it("counts up to the last sign of a run that the server had to end", () => {
    const events = [
      [clock("23", 18, 0), started("build")],
      [clock("23", 18, 10), nothing],
    ] as const;
    expect(workedOf(viewAt(events, { endedAt: clock("24", 9, 0) }), "build")).toEqual({
      milliseconds: 10 * minute,
      since: null,
      atLeast: true,
    });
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

// A run whose drawing the person changes while it runs, as the page and the receipt show it.
import { builtInTemplates, type Step, stepsAfter, type Workflow } from "@combraton/drawing";
import { hasBegun, type RunEvent } from "@combraton/runner";
import { loopKey, readHistory, type RunHistory } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";

import { happen } from "../src/happen.ts";
import { planLines, planOf, takePlan } from "../src/plan-changes.ts";
import { newProgress } from "../src/progress.ts";
import { inputOf } from "../src/records.ts";
import { linesOf } from "../src/run-log.ts";
import { runView } from "../src/view.ts";
import {
  failedOnce,
  numbered,
  paused,
  proved,
  runRecord,
  sentBack,
  started,
  workflow,
} from "./examples.ts";
import { type Chance, madeUpRun } from "./made-up-run.ts";
import { drawingWith, lint, withLint } from "./plans.ts";

const other = drawingWith({ ...lint, command: "npm t" });

const drawn = (
  type: "planChanged" | "wentOn",
  how: Partial<Extract<RunEvent, { type: "planChanged" }>> = {},
): RunEvent => ({ workflow: withLint, words: "", proposedBy: "person", ...how, type });

/** The run after these events, as the server has it. */
const after = (events: readonly RunEvent[], run = runRecord()) => {
  const all = numbered(events);
  return { run: all.reduce((now, { event }) => takePlan(now, event), run), events: all };
};

describe("a run whose drawing changed", () => {
  it("shows the drawing of now, its number, and the steps that nobody can change", () => {
    const { run, events } = after([...proved, drawn("planChanged"), started("lint")]);
    const view = runView(run, events);
    expect(view.workflow).toEqual(withLint);
    expect(view.steps.map(({ stepId, state }) => `${stepId} ${state}`)).toEqual([
      "build done",
      "review done",
      "tests done",
      "lint working",
    ]);
    const begun = ["build", "review", "tests"];
    expect(planOf(run, events.slice(0, -1))).toEqual({ plan: proved.length + 1, begun });
    expect(planOf(run, events).begun).toEqual([...begun, "lint"]);
    expect(planOf(runRecord(), numbered(proved)).plan).toBe(0);
  });

  it("names no step in its pause that is gone", () => {
    const { run, events } = after([...proved, paused("signedOut", "decide"), drawn("planChanged")]);
    const { pause } = runView(run, events);
    expect(pause).toMatchObject({ stepId: null, actions: ["continue", "end"] });
  });

  describe("while it waits at a step that would be told too much", () => {
    const text =
      "“Mend the login” did not start. Ask for a shorter one, press Apply, and Continue.";
    const what = { type: "paused", why: "agentFailed", text, isTooLong: true } as const;
    const pauseOf = (events: readonly RunEvent[]) => {
      const { run, events: all } = after(events);
      return runView(run, all).pause;
    };

    it("has no advice any more that the person may have followed already", () => {
      expect(pauseOf([{ ...what, stepId: "build" }, drawn("planChanged")])).toMatchObject({
        stepId: "build",
        isTooLong: true,
        text: "“Mend the login” did not start, because what it would be told was too long. The workflow was changed since then.",
      });
    });

    it("says it of no step by name that is gone", () => {
      expect(pauseOf([{ ...what, stepId: "decide" }, drawn("planChanged")])).toMatchObject({
        stepId: null,
        text: "A step did not start, because what it would be told was too long.",
      });
    });

    it("keeps the advice for one that was sent back: nobody can change its text any more", () => {
      const events = [...failedOnce, sentBack("tests", 2), { ...what, stepId: "build" }];
      expect(pauseOf([...events, drawn("planChanged")])).toMatchObject({ stepId: "build", text });
    });

    it("has the advice again when Continue counts too many letters once more", () => {
      const again = { type: "continued", stepId: "build", redo: false, note: "" } as const;
      const long = { ...what, stepId: "build" };
      expect(pauseOf([long, drawn("planChanged"), again, long])).toMatchObject({ text });
    });
  });

  it("stays marked as not read, because its log can hold more than the change", () => {
    const run = runRecord();
    const marked = { ...run, seen: { ...run.seen, goingOn: true } };
    expect(after([{ type: "finished" }, drawn("wentOn")], marked).run.seen.goingOn).toBe(true);
  });

  it("has one line in the log for each change, against the drawing that held then", () => {
    const { run, events } = after([
      ...proved,
      drawn("planChanged", { words: " No question, please. " }),
      drawn("planChanged", { workflow: other, proposedBy: "codex" }),
      { type: "finished" },
      drawn("wentOn", { workflow: other }),
    ]);
    const lines = linesOf(run, events).filter(({ number }) => number > proved.length);
    const command = "“Lint” now uses the command “npm t”.";
    const question = "You are no longer asked at the end, and 1 more change.";
    expect(lines.map(({ event }) => event)).toEqual(
      [
        `Changed the workflow: ${question} “No question, please.”`,
        `Changed the workflow as Codex proposed: ${command}`,
        "Went on after the end.",
      ].map((text) => ({ type: "answered", stepId: "", text })),
    );
    // The receipt can be given to others, so what the person said is not on it.
    expect(planLines(run, events)).toEqual([
      { name: "You changed the workflow", line: question },
      { name: "You changed the workflow as Codex proposed", line: command },
      { name: "You went on after the end", line: "" },
    ]);
  });

  it("knows no words of the person for sure when they changed it by hand", () => {
    const wroteBefore = [{ text: "Mend it" }];
    const plan = { ...runRecord().plan, wroteBefore };
    const given = { stepId: "build", changes: [{ part: "brief", text: "Mend it well" }] } as const;
    const byAgent = [drawn("planChanged", { proposedBy: "claude", words: "Lint it too" })];
    // From the chat about the workflow: what they asked for there stands nowhere here.
    const withoutWords = [drawn("planChanged", { proposedBy: "claude" })];
    const wrote = (events: readonly RunEvent[], one = plan) =>
      after(events, runRecord({ plan: one })).run.plan.wroteBefore;
    expect(wrote([drawn("planChanged")])).toBeUndefined();
    expect(wrote(byAgent)).toEqual(wroteBefore);
    expect(wrote(withoutWords)).toBeUndefined();
    expect(wrote(byAgent, { ...plan, given })).toBeUndefined();
  });

  it("keeps what a second path took over", () => {
    const reused = [{ stepId: "build", result: "Mended it", chatId: null, said: "" }];
    const plan = { ...runRecord().plan, reused };
    const { run, events } = after([drawn("planChanged")], runRecord({ plan }));
    expect(runView(run, events).steps[0]).toMatchObject({ state: "done", reused: true });
    expect(planOf(run, events).begun).toEqual(["build"]);
  });
});

/** Another drawing by chance, in which all that has begun is as before. */
function anotherDrawing({ input, ...history }: RunHistory, chance: Chance): Workflow {
  const { workflow: now } = input;
  const open = now.steps.filter(({ id }) => !hasBegun(history, id));
  const one = open[Math.floor(chance() * open.length)];
  const how = chance();
  const id = `new ${Math.floor(chance() * 1_000_000)}`;
  const look = { kind: "check", id, name: id, command: "true" } as const;
  if (one === undefined) {
    const last = now.steps.at(-1)?.id ?? "";
    return { ...now, steps: [...now.steps, { ...look, after: [last] }] };
  }
  const isFree = stepsAfter(now, one.id).size === 0 && now.steps.length > 1;
  if (how < 0.4 && isFree) {
    const loops = now.loops.filter(({ from, backTo }) => from !== one.id && backTo !== one.id);
    return { ...now, steps: now.steps.filter((step) => step !== one), loops };
  }
  const waits: Step = { ...one, after: [id] };
  const steps = now.steps.flatMap((step) =>
    step === one ? [{ ...look, after: one.after }, waits] : [step],
  );
  return { ...now, steps };
}

const drawings = [workflow, ...builtInTemplates.map((one) => one.workflow)].filter(
  ({ loops }) => loops.length > 0,
);

// The server reads old events with the drawing of now, and the runner with the one that held then.
it.each(drawings.map((one) => [one.name, one] as const))(
  "reads the same with the drawing of now as with the first one: %s",
  (_, first) => {
    const met = new Set<string>();
    const begin = runRecord({ plan: { ...runRecord().plan, workflow: first } });
    for (let seed = 1; seed <= 40; seed += 1) {
      const events = madeUpRun(first, seed, anotherDrawing);
      let run = begin;
      for (const [index, { event }] of events.entries()) {
        met.add(event.type);
        run = takePlan(run, event);
        const until = events.slice(0, index + 1);
        const then = readHistory(inputOf(begin, "/run"), until);
        expect(readHistory(inputOf(run, "/run"), until), `run ${seed}`).toEqual(then);
        const progress = newProgress(run.plan.workflow);
        for (const past of until) happen(progress, past);
        const { loops, steps } = run.plan.workflow;
        expect(loops.map((loop) => progress.timesBack.get(loop))).toEqual(
          loops.map((loop) => then.loopsUsed.get(loopKey(loop)) ?? 0),
        );
        expect([...progress.letThrough].toSorted()).toEqual(
          steps.flatMap(({ id }) => (then.steps.get(id)?.letThrough ? [id] : [])).toSorted(),
        );
        expect(progress.state !== "running").toBe(then.over);
      }
    }
    expect([...met]).toEqual(expect.arrayContaining(["planChanged", "wentOn", "sentBack"]));
  },
);

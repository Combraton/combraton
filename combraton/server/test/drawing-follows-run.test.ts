// The person changes the drawing of a run. The one of its work, which they see and run next, goes along.
import type { Workflow } from "@combraton/drawing";
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { followRun } from "../src/follow-run.ts";
import { closedInBetween, wentOn, withoutLog } from "./closed-in-between.ts";
import { runRecord, workflow, workRecord } from "./examples.ts";
import { firstRun, givenUp, onServer, pushWithFiles, untilRunIs } from "./more-runs.ts";
import { change, more, takeChanges, withLint } from "./plans.ts";
import { lastStart } from "./second-path.ts";
import {
  goal,
  makeTestPlace,
  projectId,
  runStateIs,
  setup,
  startWork,
  watchUntil,
} from "./testkit.ts";

/** The small drawing with a blank in its first step, and one in the command. */
const withBlanks: Workflow = {
  ...workflow,
  name: "Mend {{what}}",
  blanks: [
    { id: "what", ask: "What is broken?", example: "the menu" },
    { id: "script", ask: "Which script tests it?", example: "test" },
  ],
  steps: workflow.steps.map((step) =>
    step.kind === "check" ? { ...step, command: "npm {{script}}" } : step,
  ),
};
const values = { what: "the login", script: "test" };
const at = "2026-12-24T12:00:00.000Z";
const changed = (to: Workflow, how: { proposedBy: "person" | "codex"; words: string }) =>
  ({ type: "wentOn", workflow: to, ...how }) as const;
const byHand = { proposedBy: "person", words: "" } as const;

describe("the drawing of a work whose run was changed", () => {
  onServer(
    "is the one of the run, so nobody runs an older one than they see",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const { workId, runId } = yield* firstRun(place, server);
      yield* change(runId, { workflow: more });
      const now = yield* watchUntil(server, workId, ({ version }) => version === 2);
      expect(now.workflow).toEqual(more);
      expect(now.lastChange).toContain("Lint");
      yield* pushWithFiles(place, runId, [givenUp]);
      yield* untilRunIs(server, workId, runId, "ended");
      const old = yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }));
      expect(old.message).toBe("This drawing has changed since you looked at it.");
      const next = yield* server.runAgain({ workId, seen: 2, number: 2 });
      expect((yield* lastStart(place, next.runId)).workflow).toEqual(more);
    }),
  );

  it.live("follows also when the app was closed in between, and only once", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* place.whileOpen((server) => startWork(server));
      yield* place.runner.push(runId, { ...changed(more, byHand), type: "planChanged" });
      yield* place.whileOpen((server) =>
        watchUntil(server, workId, ({ version }) => version === 2),
      );
      const now = yield* place.whileOpen((server) => watchUntil(server, workId, () => true));
      expect(now).toMatchObject({ version: 2, workflow: more });
    }).pipe(Effect.scoped),
  );

  it.live("stays when a newer run is there by the time the change is read", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* closedInBetween(place, true);
      yield* place.runner.push(runId, wentOn);
      const putBack = withoutLog(place, runId);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, workId, runStateIs("paused"));
          yield* server.endRun({ runId });
          yield* server.runAgain({ workId, seen: 1, number: 2 });
          putBack();
          // Asking for the files of the old one reads its log.
          yield* Effect.exit(server.toBranch({ runId }));
          const old = (yield* server.showRun({ runId })).runs[0];
          expect(old?.workflow).toEqual(more);
          expect(yield* watchUntil(server, workId, () => true)).toMatchObject({
            version: 1,
            workflow,
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  onServer(
    "stays when the person has drawn something else since",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const { workId, runId } = yield* firstRun(place, server);
      const own = { ...workflow, summary: "Mine", steps: workflow.steps.slice(0, 3) };
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: own, values: {} });
      yield* change(runId, { workflow: more });
      yield* untilRunIs(server, workId, runId, "running");
      expect((yield* watchUntil(server, workId, () => true)).workflow).toEqual(own);
    }),
  );

  onServer(
    "keeps the blanks where nothing was changed",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const from = { kind: "workflow", workflow: withBlanks, values } as const;
      const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
      yield* server.saveProjectSetup({ projectId, setup });
      const { runId } = yield* server.startRun({ workId, seen: 1 });
      yield* pushWithFiles(place, runId, [{ type: "finished" }]);
      yield* untilRunIs(server, workId, runId, "done");
      const { workflow: ran } = yield* lastStart(place, runId);
      const lint = more.steps.at(-1);
      if (lint === undefined) throw new Error("There is no last step.");
      yield* change(runId, { workflow: { ...ran, steps: [...ran.steps, lint] } });
      const now = yield* watchUntil(server, workId, ({ version }) => version === 2);
      expect(now.workflow).toEqual({ ...withBlanks, steps: [...withBlanks.steps, lint] });
      expect(now.values).toEqual(values);
    }),
  );
});

describe("the work after a change of its run", () => {
  const run = runRecord();
  it("knows no longer all that the person wrote when they changed it by hand", () => {
    const work = { ...workRecord, written: [{ text: "Mend it", at }] };
    expect(followRun(work, run, changed(withLint, byHand), { at })).toMatchObject({
      workflow: withLint,
      written: null,
      changedByHand: true,
      changedByHandAt: at,
      lastChanged: { at },
      updatedAt: at,
    });
  });

  it("adds their words when an agent proposed it", () => {
    const work = { ...workRecord, written: [{ text: "Mend it", at: "earlier" }] };
    const proposed = changed(withLint, { proposedBy: "codex", words: "Lint it too" });
    expect(followRun(work, run, proposed, { at })).toMatchObject({
      written: [
        { text: "Mend it", at: "earlier" },
        { text: "Lint it too", at },
      ],
      changedByHand: false,
    });
  });

  it("keeps the goal that was typed into a blank which is gone", () => {
    const work = { ...workRecord, workflow: withBlanks, values, goal: "" };
    const filled = { ...workflow, name: "Mend the login" };
    const plan = { ...run.plan, workflow: filled };
    const to = { ...filled, name: "Mend it all" };
    const now = followRun(work, { ...run, plan }, changed(to, byHand), { at });
    expect(now.goal).toBe("the login");
    expect(now.workflow?.blanks.map(({ id }) => id)).toEqual(["script"]);
    expect(now.values).toEqual({ script: "test" });
  });

  it("is the same when it stands there already, or while an agent draws", () => {
    const event = changed(withLint, byHand);
    const done = followRun(workRecord, run, event, { at });
    expect(followRun(done, run, event, { at })).toBe(done);
    const drawing = { ...workRecord, drawingState: "drawing" as const };
    expect(followRun(drawing, run, event, { at })).toBe(drawing);
  });
});

describe("a change that the runner saved and could not start", () => {
  const lost = new RunnerError({ why: "failed", message: "The runner did not start it." });

  onServer(
    "is told as saved, and the run waits for Continue",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const { workId, runId } = yield* firstRun(place, server);
      const { start, changePlan } = place.runs;
      Object.assign(place.runs, {
        start: () => Effect.fail(lost),
        changePlan: (how: Parameters<typeof changePlan>[0]) =>
          Effect.andThen(changePlan(how), Effect.fail(lost)),
      });
      expect(yield* Effect.flip(change(runId, { workflow: more }))).toMatchObject({
        message: "The change is saved. The run stands still.",
        nextAction: "Press Continue.",
      });
      yield* untilRunIs(server, workId, runId, "paused");
      Object.assign(place.runs, { start });
      yield* server.continueRun({ runId, redo: false, note: "" });
      yield* untilRunIs(server, workId, runId, "running");
    }),
  );

  onServer(
    "is no error when the run goes on all the same",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const { workId, runId } = yield* firstRun(place, server);
      const { changePlan } = place.runs;
      Object.assign(place.runs, {
        changePlan: (how: Parameters<typeof changePlan>[0]) =>
          Effect.andThen(changePlan(how), Effect.fail(lost)),
      });
      yield* change(runId, { workflow: more });
      yield* untilRunIs(server, workId, runId, "running");
    }),
  );
});

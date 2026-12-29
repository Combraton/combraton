// What the person is told before another run starts, and what an older question can no longer start.
import type { RunEvent } from "@combraton/runner";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { checked, ended, reviewed, started, workflow } from "./examples.ts";
import {
  decided,
  finished,
  firstRun,
  givenUp,
  mergeIt,
  onServer,
  pushWithFiles,
  untilRunIs,
} from "./more-runs.ts";
import { more } from "./plans.ts";
import type { TestPlace } from "./testkit.ts";

const failed = [...reviewed, started("tests"), checked(1), givenUp];
const passes = [started("tests"), checked(0), ...decided, finished];

/** Lets a run come to a good end. */
const finishIt = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  { workId, runId }: { readonly workId: string; readonly runId: string },
  events: readonly RunEvent[] = passes,
) {
  yield* pushWithFiles(place, runId, events);
  yield* untilRunIs(server, workId, runId, "done");
});

describe("a run beside one that is in the person's folder", () => {
  onServer(
    "is told the way that keeps its changes, as long as that is open",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const from = { runId, stepId: "tests", seen: 1, number: 2 };
      const good = { workId, ...(yield* server.startFromStep(from)) };
      yield* finishIt(place, server, good);
      yield* mergeIt(server, runId);
      const again = "Press “Run it again”: that run starts from your files as they are then.";
      expect(yield* Effect.flip(server.toMerge(good))).toMatchObject({
        message: "Run 1 is in your folder already, so this one cannot go there too.",
        nextAction: `Its changes are not lost: press “Keep as a branch” on its receipt. ${again}`,
      });
      expect((yield* server.toBranch(good)).files).not.toEqual([]);
      place.branches.branch = { files: [] };
      expect((yield* Effect.flip(server.toBranch(good)))._tag).toBe("CallError");
      expect((yield* Effect.flip(server.toMerge(good))).nextAction).toBe(again);
    }),
  );
});

describe("a start from a new path that another agent did", () => {
  /** The first step is done again on a new path by somebody else, and everything after it. */
  const redone = Effect.fnUntraced(function* (
    place: TestPlace,
    server: Handlers,
    by: { readonly agent: "claude" | "codex"; readonly model: string | null },
  ) {
    const { workId, runId } = yield* firstRun(place, server);
    const redo = { runId, stepId: "build", kind: "redo", note: "", by } as const;
    const second = { workId, ...(yield* server.branchFrom(redo)) };
    yield* finishIt(place, server, second, [...reviewed, ...passes]);
    return second;
  });

  onServer(
    "says who did the step there and who has it in the drawing, and works once that is the same",
    Effect.fnUntraced(function* (place, server) {
      const second = yield* redone(place, server, { agent: "claude", model: null });
      const { places } = yield* server.startPlaces(second);
      expect(places[2]).toEqual({
        stepId: "tests",
        canStart: false,
        why: "Claude Code did “Mend the login” on this path, and the drawing gives that step to Codex.",
        nextAction: "Give it to Claude Code in the drawing, or press “Run it again”.",
      });
      const steps = workflow.steps.map((step) =>
        step.id === "build" && step.kind === "agent" ? { ...step, agent: "claude" as const } : step,
      );
      const { workId } = second;
      yield* server.changeWorkflow({
        workId,
        basedOn: 1,
        workflow: { ...workflow, steps },
        values: {},
      });
      expect((yield* server.startPlaces(second)).places[2]).toMatchObject({ canStart: true });
    }),
  );

  onServer(
    "names the model when only that was another one",
    Effect.fnUntraced(function* (place, server) {
      const second = yield* redone(place, server, { agent: "codex", model: "gpt-5.6" });
      expect((yield* server.startPlaces(second)).places[2]).toMatchObject({
        why: "Codex with GPT-5.6 did “Mend the login” on this path, and the drawing gives that step to Codex with its usual model.",
        nextAction: "Give it to Codex with GPT-5.6 in the drawing, or press “Run it again”.",
      });
    }),
  );
});

describe("a question from before another run", () => {
  onServer(
    "starts nothing any more, from the first step or from a later one",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const old = [
        server.runAgain({ workId, seen: 1, number: 2 }),
        server.startFromStep({ runId, stepId: "tests", seen: 1, number: 2 }),
      ];
      const elsewhere = yield* server.runAgain({ workId, seen: 1, number: 2 });
      yield* finishIt(place, server, { workId, ...elsewhere }, [...reviewed, ...passes]);
      const refused = yield* Effect.forEach(old, (click) => Effect.flip(click));
      const message = "Another run of this work was started since you were asked.";
      expect(refused).toMatchObject([
        { message, nextAction: "Look at its runs, then press “Run it again”." },
        { message, nextAction: "Look at its runs, then press “Start from a step”." },
      ]);
      expect((yield* server.listRuns({ workId })).runs).toHaveLength(2);
      // While the next one is open, an old click does not pass for the click that started it.
      const third = yield* server.runAgain({ workId, seen: 1, number: 3 });
      expect((yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }))).message).toBe(
        "This work is running already.",
      );
      expect(yield* server.runAgain({ workId, seen: 1, number: 3 })).toEqual(third);
    }),
  );
});

describe("the question before another run", () => {
  onServer(
    "tells which later words of the person a step hears again",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* firstRun(place, server, [
        started("build"),
        ended("build", { changedFiles: ["login.ts"] }),
        started("review"),
        ended("review", { verdict: "approved", personSaid: [{ text: "Look at the menu too." }] }),
        started("tests"),
        checked(1),
        givenUp,
      ]);
      const { places } = yield* server.startPlaces({ runId });
      expect(places[1]).toMatchObject({
        stepId: "review",
        canStart: true,
        saidLater: ["Look at the menu too."],
      });
      expect(places[2]).toMatchObject({ stepId: "tests", canStart: true });
      expect(places[2]).not.toHaveProperty("saidLater");
    }),
  );

  onServer(
    "tells for each path of the last run what is different in the drawing now",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server);
      const branch = { runId, stepId: "build", kind: "redo", note: "" } as const;
      const by = { agent: "claude", model: null } as const;
      const second = yield* server.branchFrom({ ...branch, by });
      yield* finishIt(place, server, { workId, ...second }, [...reviewed, ...passes]);
      expect((yield* server.toRunAgain({ workId })).drawingChanged).toEqual([
        { runId: second.runId, what: expect.stringContaining("Codex") },
      ]);
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: more, values: {} });
      const { drawingChanged = [] } = yield* server.toRunAgain({ workId });
      expect(drawingChanged.map((one) => one.runId)).toEqual([runId, second.runId]);
      expect(drawingChanged[0]?.what).toContain("Lint");
      // Another name is no other work, and the drawing is another one all the same.
      const renamed = { ...workflow, name: "Mend it well" };
      yield* server.changeWorkflow({ workId, basedOn: 2, workflow: renamed, values: {} });
      expect((yield* server.toRunAgain({ workId })).drawingChanged?.[0]).toEqual({
        runId,
        what: "Only names and descriptions are different now.",
      });
    }),
  );

  onServer(
    "says nothing about the drawing when it is the same",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* firstRun(place, server);
      expect(yield* server.toRunAgain({ workId })).not.toHaveProperty("drawingChanged");
    }),
  );
});

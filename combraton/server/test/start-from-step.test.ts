// "Start from a step": a new run that takes over what an older one did before that step.
import type { Workflow } from "@combraton/drawing";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { checked, ended, reviewed, sentBack, started, workflow } from "./examples.ts";
import {
  again,
  decided,
  finished,
  firstRun,
  givenUp,
  onServer,
  pushWithFiles,
  untilRunIs,
} from "./more-runs.ts";
import { lastStart } from "./second-path.ts";
import { goal, watchUntil } from "./testkit.ts";

/** The tests failed, and the person ended the run there. */
const failed = [...reviewed, started("tests"), checked(1), givenUp];
const read = (path: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(path));

/** The small drawing with other words for one of its steps. */
const withChanged = (id: string, brief: string): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.id === id && step.kind !== "check" && step.kind !== "question" ? { ...step, brief } : step,
  ),
});

describe("the places to start from", () => {
  onServer(
    "are the steps with saved files, each with what is taken over and what runs",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* firstRun(place, server, failed);
      const told = yield* server.startPlaces({ runId });
      expect(told).toMatchObject({ number: 2, version: 1, goal, recommended: "tests" });
      expect(told.places).toEqual([
        {
          stepId: "build",
          canStart: false,
          why: "Nothing was done before this step, so there is nothing to take over.",
          nextAction: expect.stringContaining("Press “Run it again”"),
        },
        {
          stepId: "review",
          canStart: true,
          kept: ["build"],
          again: ["review", "tests", "decide"],
          filesFrom: expect.any(String),
        },
        {
          stepId: "tests",
          canStart: true,
          kept: ["build", "review"],
          again: ["tests", "decide"],
          filesFrom: expect.any(String),
        },
        {
          stepId: "decide",
          canStart: false,
          why: "This step has not run.",
          nextAction: "Choose an earlier step, or press “Run it again”.",
        },
      ]);
    }),
  );

  onServer(
    "recommend none after a good end, and none when the person stopped it",
    Effect.fnUntraced(function* (place, server) {
      const done = yield* firstRun(place, server);
      expect((yield* server.startPlaces(done)).recommended).toBeNull();
      const stopped = yield* firstRun(place, server, [...reviewed, started("tests"), givenUp]);
      const told = yield* server.startPlaces(stopped);
      expect(told.recommended).toBeNull();
      expect(told.places[2]).toMatchObject({ stepId: "tests", canStart: true });
    }),
  );

  onServer(
    "leave out a last question: no step after it says what the files were",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* firstRun(place, server);
      const { places } = yield* server.startPlaces({ runId });
      expect(places[3]).toEqual({
        stepId: "decide",
        canStart: false,
        why: "Nothing ran after this question, so its files were not saved.",
        nextAction: "Choose an earlier step, or press “Run it again”.",
      });
      const refused = yield* Effect.flip(
        server.startFromStep({ runId, stepId: "decide", seen: 1, number: 2 }),
      );
      expect(refused.message).toBe("Nothing ran after this question, so its files were not saved.");
    }),
  );
});

describe("a run from a step in the middle", () => {
  onServer(
    "names the step of the older run beside its files, and gives the lines of that step",
    Effect.fnUntraced(function* (place, server) {
      const old = yield* firstRun(place, server, failed);
      const from = { runId: old.runId, stepId: "tests", seen: 1, number: 2 };
      const { runId } = yield* server.startFromStep(from);
      yield* lastStart(place, runId);
      const { files } = yield* server.runFiles({ runId });
      expect(files).toMatchObject([{ path: "login.ts", how: "changed", steps: ["build"] }]);
      const asked = { runId, path: "login.ts", stepId: "build", round: null };
      const lines = yield* server.runFileLines(asked);
      expect(lines).toMatchObject({ runId, stepId: "build", noLines: null, rounds: [1] });
      expect(lines.patch).toContain("+build\n");
    }),
  );

  onServer(
    "is a new run with the files of that moment and the results before it",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const old = yield* lastStart(place, runId);
      // What happened in the old folder since is not of that moment.
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(`${old.folder}/login.ts`, "changed later");
      const next = yield* server.startFromStep({ runId, stepId: "tests", seen: 1, number: 2 });
      const input = yield* lastStart(place, next.runId);
      expect(input).toMatchObject({
        goal,
        workflow,
        note: null,
        reused: [
          { stepId: "build", result: "build is ready", chatId: "chat-build" },
          { stepId: "review", result: "All good" },
        ],
        continueChats: [
          { stepId: "build", from: { chatId: "chat-build", turn: "turn 1" } },
          { stepId: "review", from: { chatId: "chat-review", turn: "turn 1" } },
        ],
      });
      expect(input).not.toHaveProperty("begunFrom");
      expect(input.folder).not.toBe(old.folder);
      expect(yield* read(`${input.folder}/login.ts`)).toBe("build");

      const { runs } = yield* watchUntil(server, workId, () => true);
      expect(runs).toMatchObject([
        {
          runId: next.runId,
          path: "first",
          branchedFrom: null,
          begunFrom: { runId, number: 1, stepId: "tests" },
          steps: [{ reused: true, state: "done" }, { reused: true, state: "done" }, {}, {}],
        },
      ]);
      const list = (yield* server.listRuns({ workId })).runs;
      expect(list.map(({ number, from }) => [number, from?.number])).toEqual([
        [2, 1],
        [1, undefined],
      ]);
      expect(list[1]?.paths[0]).toMatchObject({ state: "ended", failedStep: "tests" });
    }),
  );

  onServer(
    "takes the last round of each step, when the work was sent back before",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* firstRun(place, server, [
        ...reviewed,
        started("tests"),
        checked(1),
        sentBack("tests", 2),
        started("build", 2),
        ended("build", { result: "Second try", changedFiles: ["login.ts"] }, 2),
        started("review", 2),
        ended("review", { verdict: "approved", result: "Better" }, 2),
        started("tests", 2),
        checked(1, "", 2),
        givenUp,
      ]);
      const next = yield* server.startFromStep({ runId, stepId: "tests", seen: 1, number: 2 });
      expect((yield* lastStart(place, next.runId)).reused).toMatchObject([
        { stepId: "build", result: "Second try" },
        { stepId: "review", result: "Better" },
      ]);
    }),
  );

  onServer(
    "can begin from any older run, and from a second path",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server);
      const branch = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
      const second = yield* server.branchFrom(branch);
      yield* pushWithFiles(place, second.runId, [...decided, finished]);
      yield* untilRunIs(server, workId, second.runId, "done");
      const newer = yield* again(server, workId);
      yield* pushWithFiles(place, newer, failed);
      yield* untilRunIs(server, workId, newer, "ended");

      const next = yield* server.startFromStep({ runId, stepId: "review", seen: 1, number: 3 });
      expect((yield* lastStart(place, next.runId)).reused.map(({ stepId }) => stepId)).toEqual([
        "build",
      ]);
      yield* pushWithFiles(place, next.runId, [givenUp]);
      yield* untilRunIs(server, workId, next.runId, "ended");
      const { places } = yield* server.startPlaces(second);
      expect(places[2]).toEqual({
        stepId: "tests",
        canStart: false,
        why: "This path took this step over and did not run it.",
        nextAction: "Open the first path of run 1, and start from this step there.",
      });
    }),
  );

  onServer(
    "can itself be the one that the next begins from",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const two = yield* server.startFromStep({ runId, stepId: "review", seen: 1, number: 2 });
      yield* pushWithFiles(place, two.runId, [
        started("review"),
        ended("review", { verdict: "approved", result: "Good now" }),
        started("tests"),
        checked(1),
        givenUp,
      ]);
      yield* untilRunIs(server, workId, two.runId, "ended");
      const { places, recommended } = yield* server.startPlaces(two);
      expect(recommended).toBe("tests");
      expect(places[0]).toMatchObject({
        canStart: false,
        why: "This run took this step over and did not run it.",
        nextAction: "Open run 1, and start from this step there.",
      });
      const three = yield* server.startFromStep({ ...two, stepId: "tests", seen: 1, number: 3 });
      const input = yield* lastStart(place, three.runId);
      expect(input.reused).toMatchObject([
        { stepId: "build", result: "build is ready" },
        { stepId: "review", result: "Good now" },
      ]);
      expect(yield* read(`${input.folder}/login.ts`)).toBe("build");
      const details = yield* server.stepDetails({ ...three, stepId: "build", round: null });
      expect(details.brief).toBe("The brief of build, word for word");
      const { runs } = yield* watchUntil(server, workId, () => true);
      expect(runs[0]?.begunFrom).toEqual({ runId: two.runId, number: 2, stepId: "tests" });
    }),
  );
});

describe("the drawing of a run from a step", () => {
  onServer(
    "is the one on the screen, with the new words for what runs",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const changed = withChanged("review", "Look twice.");
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: changed, values: {} });
      const old = yield* Effect.flip(
        server.startFromStep({ runId, stepId: "review", seen: 1, number: 2 }),
      );
      expect(old.message).toBe("This drawing has changed since you looked at it.");
      const next = yield* server.startFromStep({ runId, stepId: "review", seen: 2, number: 2 });
      expect((yield* lastStart(place, next.runId)).workflow).toEqual(changed);
    }),
  );

  onServer(
    "keeps no result of a step that is drawn in another way now",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const changed = withChanged("build", "Write it anew.");
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: changed, values: {} });
      const refused = yield* Effect.flip(
        server.startFromStep({ runId, stepId: "tests", seen: 2, number: 2 }),
      );
      expect(refused).toMatchObject({
        message:
          "“Mend the login” is drawn in another way since this run, so its result does not fit.",
        nextAction: "Undo that change in the drawing, or press “Run it again”.",
      });
      const { places, recommended } = yield* server.startPlaces({ runId });
      expect(places.every(({ canStart }) => !canStart)).toBe(true);
      expect(recommended).toBeNull();
    }),
  );
});

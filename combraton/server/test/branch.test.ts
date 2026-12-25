// Where a second path leaves the first one, and what its agents are told.
import type { Workflow } from "@combraton/drawing";
import type { BranchKind } from "@combraton/drawing/views";
import { type FilePoint, type RunEvent, RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { branchPoint } from "../src/branch-point.ts";
import { progressOf } from "../src/view.ts";
import {
  answers,
  asks,
  checked,
  ended,
  numbered,
  proved,
  runRecord,
  sentBack,
  started,
  workflow,
} from "./examples.ts";
import { finish, lastStart } from "./second-path.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

const files = (ref: string): FilePoint => ({ folder: "/runs/run-1", ref });
/** A step starts, and its files are saved under this name. */
const startsWith = (stepId: string, ref: string, round = 1): RunEvent => {
  const event = started(stepId, round);
  return event.type === "stepStarted" ? { ...event, filesBefore: files(ref) } : event;
};

const pointOf = (
  events: readonly RunEvent[],
  stepId: string,
  kind: BranchKind,
  drawn = workflow,
) => {
  const run = runRecord();
  const facts = { ...run, plan: { ...run.plan, workflow: drawn } };
  const { progress } = progressOf(facts, numbered(events));
  const point = branchPoint(progress, numbered(events), { stepId, kind });
  return [point.files?.ref ?? null, ...point.kept];
};

describe("the place where a second path begins", () => {
  const twice = [
    startsWith("build", "start"),
    ended("build"),
    startsWith("review", "built"),
    ended("review", { verdict: "sendBack", mustChange: "Look again" }),
    sentBack("review", 2),
    startsWith("build", "sent back", 2),
    ended("build", {}, 2),
    startsWith("review", "built twice", 2),
    ended("review", { verdict: "approved" }, 2),
    startsWith("tests", "reviewed"),
    checked(0),
  ];

  it("is after the last round of a step, or before its first one", () => {
    expect(pointOf(twice, "build", "branch")).toEqual(["built twice", "build"]);
    expect(pointOf(twice, "build", "redo")).toEqual(["start"]);
    expect(pointOf(twice, "review", "branch")).toEqual(["reviewed", "build", "review"]);
    expect(pointOf(twice, "review", "redo")).toEqual(["built twice", "build"]);
    expect(pointOf(twice, "tests", "redo")).toEqual(["reviewed", "build", "review"]);
  });

  it("is now when nothing has started since, also after a question", () => {
    expect(pointOf(twice, "tests", "branch")).toEqual([null, "build", "review", "tests"]);
    const asked = [...twice, started("decide"), asks];
    expect(pointOf(asked, "tests", "branch")).toEqual([null, "build", "review", "tests"]);
    const over = [...asked, answers(0)];
    expect(pointOf(over, "decide", "redo")).toEqual([null, "build", "review", "tests"]);
  });

  it("keeps a step that only read beside it, and does one again that changed files since", () => {
    const [build] = workflow.steps;
    if (build?.kind !== "agent") throw new Error("The example has changed.");
    const step = (id: string, how: "reads" | "changes", after: readonly string[]) =>
      ({ ...build, id, name: id, files: how, after }) as const;
    const side = (how: "reads" | "changes"): Workflow => ({
      ...workflow,
      loops: [],
      steps: [step("one", "reads", []), step("two", how, []), step("last", "changes", ["one"])],
    });
    const events = [
      startsWith("one", "start"),
      startsWith("two", "start"),
      ended("one"),
      startsWith("last", "start"),
      ended("two"),
      ended("last"),
    ];
    expect(pointOf(events, "one", "branch", side("reads"))).toEqual(["start", "one", "two"]);
    expect(pointOf(events, "one", "branch", side("changes"))).toEqual(["start", "one"]);
  });
});

describe("the second path", () => {
  it.live("gets the results of the first one, and the note goes to the step itself", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId } = yield* finish(place, server);
          const by = { agent: "claude", model: "a model" } as const;
          const input = { runId, stepId: "build", kind: "redo", note: " Smaller. ", by } as const;
          const second = yield* server.branchFrom(input);
          const plan = yield* lastStart(place, second.runId);
          expect(plan).toMatchObject({
            note: { stepIds: ["build"], text: "Smaller." },
            saidBefore: [],
            reused: [],
            continueChats: [],
          });
          expect(plan.workflow.steps[0]).toMatchObject({ agent: "claude", model: "a model" });
          expect(plan).not.toHaveProperty("taken");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is refused in a sentence when it cannot be", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const early = yield* startWork(server);
          const nothing = { note: "", by: null } as const;
          const refusal = (input: object) =>
            Effect.flip(
              server.branchFrom({
                runId: "",
                stepId: "build",
                kind: "branch",
                ...nothing,
                ...input,
              }),
            ).pipe(Effect.map(({ message }) => message));
          expect(yield* refusal({ runId: early.runId })).toBe("This step has not run yet.");

          const { runId, workId } = yield* finish(place, server);
          expect(yield* refusal({ runId, stepId: "gone" })).toBe("This step is no longer here.");
          expect(yield* refusal({ runId, stepId: "decide" })).toBe(
            "Nothing comes after this step.",
          );
          const other = { agent: "claude", model: null };
          expect(yield* refusal({ runId, by: other })).toContain("Another agent can only do");
          expect(yield* refusal({ runId, stepId: "tests", note: "Smaller" })).toContain(
            "nobody would read your note",
          );
          const second = yield* server.branchFrom({
            runId,
            stepId: "build",
            kind: "branch",
            ...nothing,
          });
          const { folder } = yield* lastStart(place, second.runId);
          expect(yield* refusal({ runId })).toBe("There is a second path already.");
          expect(yield* refusal({ runId: second.runId })).toContain("there can be only two");
          // One that is open is not started again by "Run", and no third run begins beside it.
          const run = yield* Effect.flip(server.startRun({ workId, seen: 1 }));
          expect(run.message).toBe("The second path of this work is still open.");
          expect(yield* fs.exists(folder)).toBe(true);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("copies no chat whose place at the end of the step is not known", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          // Somebody may have said more in this chat since, and nobody knows where that begins.
          const events = proved.map((event) =>
            event.type === "stepEnded" && event.stepId === "build"
              ? { ...event, savePoint: null }
              : event,
          );
          const { runId } = yield* finish(place, server, events);
          const input = { stepId: "review", kind: "branch", note: "", by: null } as const;
          const second = yield* server.branchFrom({ runId, ...input });
          const plan = yield* lastStart(place, second.runId);
          expect(plan.continueChats.map(({ stepId }) => stepId)).toEqual(["review"]);
          expect(plan.reused.map(({ stepId }) => stepId)).toEqual(["build", "review"]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("offers every step that something can go on from, until there is one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId } = yield* finish(place, server);
          // Nothing comes after the question, so nothing can go on from it.
          expect(yield* server.branchPlaces({ runId })).toEqual({
            places: [
              { stepId: "build", kept: ["build"] },
              { stepId: "review", kept: ["build", "review"] },
              { stepId: "tests", kept: ["build", "review", "tests"] },
            ],
          });
          const input = { runId, stepId: "build", kind: "branch", note: "", by: null } as const;
          yield* lastStart(place, (yield* server.branchFrom(input)).runId);
          expect(yield* Effect.flip(server.branchPlaces({ runId }))).toMatchObject({
            message: "There is a second path already.",
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("without a folder says what helps when another one is wanted", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId, workId } = yield* finish(place, server);
          const { create } = place.folders;
          const refusal = new RunnerError({ why: "failed", message: "npm install failed." });
          Object.assign(place.folders, { create: () => Effect.fail(refusal) });
          const input = { runId, stepId: "build", kind: "branch", note: "", by: null } as const;
          const second = yield* server.branchFrom(input);
          yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "paused");
          expect(yield* Effect.flip(server.branchFrom(input))).toMatchObject({
            message: "There is a second path already, but it has no folder yet.",
            nextAction: "Let it go on, or end it and try again.",
          });
          Object.assign(place.folders, { create });
          yield* server.endRun({ runId: second.runId });
          const third = yield* server.branchFrom(input);
          expect((yield* lastStart(place, third.runId)).folder).not.toBe("");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("says on the card when an agent does not have the earlier chat", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId, workId } = yield* finish(place, server);
          const input = { stepId: "review", kind: "branch", note: "", by: null } as const;
          const second = yield* server.branchFrom({ runId, ...input });
          const plan = yield* lastStart(place, second.runId);
          // A check can send the work back to the build, which then goes on in a copy of its chat.
          expect(plan.continueChats.map(({ stepId, from }) => [stepId, from.chatId])).toEqual([
            ["build", "chat-build"],
            ["review", "chat-review"],
          ]);
          place.asText.add("chat-build");
          const back = [started("tests"), checked(1), sentBack("tests", 1)];
          const starts = (stepId: string, chatId: string | null) =>
            [
              { type: "stepStarting", stepId, round: 1, again: false, chatId, filesBefore },
              started(stepId),
              ended(stepId),
            ] as const;
          const filesBefore = files("sent back");
          const agents = [...starts("build", "chat-build"), ...starts("review", null)];
          yield* pushAll(place, second.runId, [...back, ...agents]);
          const shown = yield* watchUntil(server, workId, ({ runs }) =>
            Boolean(runs[1]?.steps[1]?.warning),
          );
          expect(shown.runs[1]?.steps.map(({ warning }) => warning).slice(0, 2)).toEqual([
            "The earlier chat could not be copied, so the agent got a text about it.",
            "The earlier chat is gone, so the agent knows only the results from before.",
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});

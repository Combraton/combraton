// What the person changes of what a step was given, on its way to the second path and back to the page.
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { CallInput, GivenChange } from "@combraton/drawing/views";
import { StepMemory } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ChatSteps } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import { decide, folderOf, wrote } from "./path-notes.ts";
import { finish, lastStart } from "./second-path.ts";
import { goal, makeTestPlace, projectId, pushAll, startWork, watchUntil } from "./testkit.ts";

type Server = Parameters<Parameters<Effect.Success<typeof makeTestPlace>["whileOpen"]>[0]>[0];

const provided = <A, E>(
  test: Effect.Effect<A, E, NodeServices.NodeServices | import("effect/Scope").Scope>,
) => test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const redo = (runId: string, stepId: string, changes: readonly GivenChange[]) =>
  ({ runId, stepId, kind: "redo", note: "", by: null, changes }) as const;
const refused = (server: Server, input: CallInput<"branchFrom">) =>
  Effect.map(Effect.flip(server.branchFrom(input)), ({ reason, message }) => [reason, message]);

const brief: GivenChange = { part: "brief", text: "Look only for spelling." };
const noGoal: GivenChange = { part: "goal", text: null };
const less: GivenChange = { part: "handOff", stepId: "build", text: "The login is mended." };

it.live("the changes go to the runner as they are, and stay after a new start of the app", () =>
  provided(
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { runId, workId, second } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* finish(place, server);
          const changes = [brief, noGoal, less];
          const made = yield* server.branchFrom(redo(work.runId, "review", changes));
          const input = yield* lastStart(place, made.runId);
          expect(input).toMatchObject({ goal, given: { stepId: "review", changes } });
          // The drawing is the same, and nobody else gets the changes.
          expect(input.workflow.steps[1]).toMatchObject({ brief: "Look for mistakes." });
          return { ...work, second: made.runId };
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* pushAll(place, second, [started("review"), ended("review", {})]);
          const { runs } = yield* watchUntil(server, workId, ({ runs: [, one] }) =>
            (one?.steps ?? []).some((step) => step.stepId === "review" && step.state === "done"),
          );
          expect(runs[0]?.branchedFrom).toBeNull();
          expect(runs[1]?.branchedFrom).toEqual({
            runId,
            stepId: "review",
            kind: "redo",
            note: "",
            changes: [brief, noGoal, less],
          });
          const now = yield* server.stepDetails({ runId: second, stepId: "review", round: null });
          expect(now.parts).toEqual([
            { ...brief, change: "rewritten" },
            { part: "goal", text: goal, change: "leftOut" },
            { part: "handOff", from: "build", text: less.text, change: "rewritten" },
          ]);
          const before = yield* server.stepDetails({ runId, stepId: "review", round: null });
          expect(before.parts?.map(({ part, change }) => [part, change])).toEqual([
            ["brief", undefined],
            ["goal", undefined],
            ["handOff", undefined],
          ]);
          expect(before.parts?.[2]?.text).toContain("build");
        }),
      );
    }),
  ),
);

it.live("a note that is left out is not told to that step again, and is still named", () =>
  provided(
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const earlier = yield* startWork(server);
          yield* pushAll(place, earlier.runId, [...wrote("build", "Use UTC", "Use tabs")]);
          yield* watchUntil(server, earlier.workId, ({ runs }) =>
            (runs[0]?.steps ?? []).some(({ state }) => state === "done"),
          );
          yield* decide(server, "Use UTC", true);

          const { textFor } = yield* StepMemory;
          const { runId, workId } = yield* startWork(server);
          const folder = yield* folderOf(place, runId);
          const step = { projectId, goal, brief: "Build it.", agent: "codex", folder } as const;
          yield* textFor({ ...step, runId, stepId: "build", round: 1 });
          yield* pushAll(place, runId, [
            started("build"),
            ended("build", {}),
            { type: "finished" },
          ]);
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.state === "done");
          const { memoryGiven } = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
          const note = memoryGiven.find(({ text }) => text === "Use UTC");
          expect(note).toMatchObject({
            kind: "decision",
            by: "codex",
            source: { workId: earlier.workId, stepId: "build" },
          });

          const change = { part: "memory", memoryId: note?.memoryId ?? "", text: "" } as const;
          const second = yield* server.branchFrom(redo(runId, "build", [change]));
          const { given } = yield* lastStart(place, second.runId);
          // The words are those that the server knows.
          expect(given?.changes).toEqual([{ ...change, text: "Use UTC" }]);
          const leftOut = [change.memoryId];
          const told = yield* textFor({
            ...step,
            runId: second.runId,
            stepId: "build",
            round: 1,
            leftOut,
          });
          expect(told.confirmed).toBe("");
          expect(told.others).toContain("Use tabs");

          const chatId = "chat of the second path";
          const about = { stepId: "build", round: 1, chatId, brief: "", filesBefore: null };
          yield* pushAll(place, second.runId, [{ type: "stepStarted", ...about }]);
          yield* watchUntil(server, workId, ({ runs }) =>
            (runs[1]?.steps ?? []).some((one) => one.chatId === chatId),
          );
          const details = yield* server.stepDetails({ ...second, stepId: "build", round: 1 });
          expect(details.memoryLeftOut).toEqual([{ memoryId: change.memoryId, text: "Use UTC" }]);
          // Its agent cannot look the note up either, and every other one can.
          const { placeOf } = yield* ChatSteps;
          expect(yield* placeOf({ projectId, chatId })).toMatchObject({ without: leftOut });
          const other = yield* placeOf({ projectId, chatId: "chat-build" });
          expect(other).not.toHaveProperty("without");
        }),
      );
    }),
  ),
);

it.live(
  "changes are refused where no agent does the step again, and for what it was not given",
  () =>
    provided(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { runId } = yield* finish(place, server);
            const noAgent = [
              "wrongInput",
              "Only a step that an agent does again can be given something else.",
            ];
            const keeps = { ...redo(runId, "review", [brief]), kind: "branch" } as const;
            expect(yield* refused(server, keeps)).toEqual(noAgent);
            expect(yield* refused(server, redo(runId, "tests", [brief]))).toEqual(noAgent);
            const unknown: readonly (readonly [string, GivenChange])[] = [
              ["what this step handed on", { ...less, stepId: "tests" }],
              ["this note", { part: "memory", memoryId: "no such note", text: "" }],
            ];
            for (const [what, change] of unknown) {
              expect(yield* refused(server, redo(runId, "review", [change]))).toEqual([
                "wrongInput",
                `This step was not given ${what}.`,
              ]);
            }
            const empty = redo(runId, "review", [{ part: "brief", text: "  " }]);
            expect(yield* refused(server, empty)).toEqual([
              "wrongInput",
              "A part that you changed is empty.",
            ]);
            // What stays as it was is no change.
            const same: GivenChange = { part: "goal", text: goal };
            const second = yield* server.branchFrom(redo(runId, "review", [same]));
            expect(yield* lastStart(place, second.runId)).not.toHaveProperty("given");
          }),
        );
      }),
    ),
);

it.live("says which steps stay when one is done again", () =>
  provided(
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId } = yield* finish(place, server);
          const placesOf = (stepId: string) => server.branchPlaces({ runId, redo: stepId });
          expect(yield* placesOf("review")).toEqual({
            places: [{ stepId: "review", kept: ["build"] }],
          });
          expect(yield* placesOf("build")).toEqual({ places: [{ stepId: "build", kept: [] }] });
        }),
      );
    }),
  ),
);

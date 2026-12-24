// What the list of old folders says, and what is refused before anything is removed.
import type { OldFolders } from "@combraton/drawing/views";
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { answers, asks, proved, started } from "./examples.ts";
import { finish, lastStart } from "./second-path.ts";
import {
  makeTestPlace,
  projectId,
  pushAll,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const listOf = (server: Handlers, id = projectId) =>
  Effect.map(
    server.getProject({ projectId: id, withOldFolders: true }),
    ({ oldFolders }): readonly OldFolders[] => oldFolders ?? [],
  );

const holdsIn = (server: Handlers) =>
  Effect.map(listOf(server), (works) =>
    works.flatMap(({ folders }) => folders.map(({ path, holds }) => `${path}: ${holds}`)),
  );

/** A finished run whose agent changed one file, with where it worked. */
const withChange = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId, runId } = yield* finish(place, server);
  const { folder } = yield* lastStart(place, runId);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.writeFileString(`${folder}/login.ts`, "new");
  return { workId, runId, folder };
});

const stateOf = (server: Handlers, runId: string) =>
  Effect.map(
    listOf(server),
    (works) =>
      works.flatMap(({ folders }) => folders).find((one) => one.runId === runId)?.state ?? "",
  );

const test = <E>(
  name: string,
  work: (place: TestPlace, server: Handlers) => Effect.Effect<void, E, FileSystem.FileSystem>,
) =>
  it.live(name, () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) => work(place, server));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

describe("the list of old folders", () => {
  test(
    "has no work with a run that is open or paused",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* startWork(server);
      expect(yield* listOf(server)).toEqual([]);
      yield* pushAll(place, runId, [
        ...proved,
        { type: "paused", stepId: "decide", why: "youStopped", text: "" },
      ]);
      yield* watchUntil(server, workId, ({ state }) => state === "paused");
      expect(yield* listOf(server)).toEqual([]);
      const refused = yield* Effect.flip(server.endRun({ runId, removeFolder: "" }));
      expect(refused.message).toBe("This work is not over yet.");
      // It was not ended by that either.
      expect((yield* server.receipt({ runId })).mergedAt).toBeNull();
      yield* watchUntil(server, workId, ({ state }) => state === "paused");
    }),
  );

  test(
    "says what would be lost, and forgets a merge as soon as the files are others",
    Effect.fnUntraced(function* (place, server) {
      const { runId, folder } = yield* withChange(place, server);
      expect(yield* holdsIn(server)).toEqual(["first: changes"]);
      const [work] = yield* listOf(server);
      expect(work?.title).not.toBe("");
      expect(work?.endedAt).toMatch(/^\d{4}-/);
      expect(work?.folders[0]?.bytes).toBeGreaterThan(0);

      const { state } = yield* server.toMerge({ runId });
      yield* server.merge({ runId, seen: state });
      expect(yield* holdsIn(server)).toEqual(["first: merged"]);
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(`${folder}/login.ts`, "newer");
      expect(yield* holdsIn(server)).toEqual(["first: changedSince"]);
    }),
  );

  test(
    "says when nobody can read a folder, and when a run changed nothing",
    Effect.fnUntraced(function* (place, server) {
      yield* finish(place, server);
      expect(yield* holdsIn(server)).toEqual(["first: nothing"]);
      const broken = new RunnerError({ why: "failed", message: "No git here." });
      Object.assign(place.folders, { changes: () => Effect.fail(broken) });
      expect(yield* holdsIn(server)).toEqual(["first: unknown"]);
    }),
  );

  test(
    "answers also for a project that is no longer in the app",
    Effect.fnUntraced(function* (_place, server) {
      expect(yield* listOf(server, "gone")).toEqual([]);
    }),
  );
});

describe("removing a folder", () => {
  test(
    "is refused when the files are others than in the list, or an agent works there",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId, folder } = yield* withChange(place, server);
      const fs = yield* FileSystem.FileSystem;
      const seen = yield* stateOf(server, runId);
      yield* fs.writeFileString(`${folder}/login.ts`, "newer");
      const others = yield* Effect.flip(server.endRun({ runId, removeFolder: seen }));
      expect(others.message).toBe("The files of this run are others than you saw in the list.");

      const work = yield* watchUntil(server, workId, () => true);
      const chatId = work.runs[0]?.steps.find((step) => step.chatId !== null)?.chatId ?? "";
      place.agents.chatsAtWork.add(chatId);
      const now = yield* stateOf(server, runId);
      const busy = yield* Effect.flip(server.endRun({ runId, removeFolder: now }));
      expect(busy.message).toBe("An agent is still at work in the folder of this path.");
      expect(yield* fs.exists(folder)).toBe(true);
      expect(yield* holdsIn(server)).toEqual(["first: changes"]);
    }),
  );

  test(
    "leaves the run as it was when the folder could not go",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* withChange(place, server);
      const removeFolder = yield* stateOf(server, runId);
      const { remove } = place.folders;
      const refusal = new RunnerError({
        why: "failed",
        message: "The folder could not be removed.",
      });
      Object.assign(place.folders, { remove: () => Effect.fail(refusal) });
      const failed = yield* Effect.flip(server.endRun({ runId, removeFolder }));
      expect(failed.message).toBe("The folder could not be removed.");
      const { runs } = yield* watchUntil(server, workId, () => true);
      expect(runs[0]?.folderRemoved).toBeUndefined();
      expect((yield* server.toMerge({ runId })).files).toHaveLength(1);

      Object.assign(place.folders, { remove });
      yield* server.endRun({ runId, removeFolder });
      yield* watchUntil(server, workId, (one) => one.runs[0]?.folderRemoved === true);
      expect(yield* listOf(server)).toEqual([]);
      // A second click finds nothing to do.
      yield* server.endRun({ runId, removeFolder });
    }),
  );

  test(
    "lists the rest of a folder that went only in part, and can finish it",
    Effect.fnUntraced(function* (place, server) {
      const { runId, folder } = yield* withChange(place, server);
      const removeFolder = yield* stateOf(server, runId);
      const fs = yield* FileSystem.FileSystem;
      const { remove } = place.folders;
      // As the real one does it: away under its own name first, and then the disk fails.
      const refusal = new RunnerError({
        why: "failed",
        message: "The folder could not be removed.",
      });
      const half = `${folder}/files`;
      Object.assign(place.folders, {
        remove: () =>
          fs
            .rename(folder, `${folder} away`)
            .pipe(Effect.orDie, Effect.andThen(Effect.fail(refusal))),
      });
      yield* Effect.flip(server.endRun({ runId, removeFolder }));
      yield* fs.makeDirectory(folder);
      yield* fs.writeFileString(half, "a rest");
      expect(yield* holdsIn(server)).toEqual(["first: rest"]);
      const merge = yield* Effect.flip(server.toMerge({ runId }));
      expect(merge.message).toContain("You removed the folder of this path");
      const redo = { runId, stepId: "build", kind: "redo", note: "", by: null } as const;
      expect((yield* Effect.flip(server.branchFrom(redo))).message).toContain("is gone");

      Object.assign(place.folders, { remove });
      yield* server.endRun({ runId, removeFolder: yield* stateOf(server, runId) });
      expect(yield* listOf(server)).toEqual([]);
    }),
  );

  test(
    "waits for the other path of the work",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* withChange(place, server);
      const removeFolder = yield* stateOf(server, runId);
      const redo = { runId, stepId: "build", kind: "redo", note: "", by: null } as const;
      const second = yield* server.branchFrom(redo);
      yield* watchUntil(server, workId, ({ runs }) => runs.length === 2);
      const refused = yield* Effect.flip(server.endRun({ runId, removeFolder }));
      expect(refused.message).toBe("This work is not over yet.");
      expect(yield* listOf(server)).toEqual([]);
      yield* lastStart(place, second.runId);
      yield* pushAll(place, second.runId, [started("decide"), asks, answers(0)]);
      yield* pushAll(place, second.runId, [{ type: "finished" }]);
      yield* watchUntil(server, workId, ({ state }) => state === "done");
      expect(yield* holdsIn(server)).toEqual(["first: changes", "second: changes"]);
    }),
  );
});

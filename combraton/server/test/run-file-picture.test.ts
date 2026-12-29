// Both sides of a changed picture: of the whole run, and of one round of one step.
import type { RunFilePicture } from "@combraton/drawing/views";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { sentBack } from "./examples.ts";
import { stateOf, test, withChange } from "./old-folders.ts";
import { runAtWork } from "./run-at-work.ts";
import { watchUntil } from "./testkit.ts";

/** The text that the made up folders gave as a picture, or why they gave none. */
const read = (picture: RunFilePicture) =>
  "data" in picture ? atob(picture.data) : picture.noPicture;

const bothSides = (
  server: Handlers,
  runId: string,
  path: string,
  { stepId = null, round = null }: { stepId?: string | null; round?: number | null } = {},
) =>
  Effect.forEach(["before", "now"] as const, (side) =>
    Effect.map(server.runFilePicture({ runId, path, stepId, round, side }), read),
  );

test(
  "each round of a step has its own two sides, and the run has the first and the last",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.write("login.ts", "by build");
    yield* run.end("build", { changedFiles: ["login.ts"] });
    yield* run.push(sentBack("review", 2));
    yield* run.begin("build", 2);
    yield* run.write("login.ts", "by build again");
    yield* run.end("build", { changedFiles: ["login.ts"] }, 2);
    yield* run.begin("tests");
    yield* run.remove("login.ts");
    yield* run.write("moved.ts", "by build again");

    const of = (path: string, which?: { stepId: string; round?: number }) =>
      bothSides(server, run.runId, path, which);
    expect(yield* of("moved.ts")).toEqual(["notThere", "by build again"]);
    expect(yield* of("login.ts")).toEqual(["old", "notThere"]);
    expect(yield* of("moved.ts", { stepId: "tests" })).toEqual([
      "by build again",
      "by build again",
    ]);
    expect(yield* of("moved.ts", { stepId: "build" })).toEqual(["by build", "by build again"]);
    expect(yield* of("moved.ts", { stepId: "build", round: 1 })).toEqual(["old", "by build"]);
  }),
);

test(
  "a step that moved a picture has nothing now under the old name, and tells that name",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.remove("login.ts");
    yield* run.write("moved.ts", "old");
    yield* run.end("build", { changedFiles: ["login.ts", "moved.ts"] });
    const of = (path: string) => bothSides(server, run.runId, path, { stepId: "build" });
    expect(yield* of("login.ts")).toEqual(["old", "notThere"]);
    expect(yield* of("moved.ts")).toEqual(["old", "old"]);
    const which = { runId: run.runId, stepId: "build", round: null, side: "before" } as const;
    const before = yield* server.runFilePicture({ ...which, path: "moved.ts" });
    expect(before.movedFrom).toBe("login.ts");
    const own = yield* server.runFilePicture({ ...which, path: "login.ts" });
    expect(own.movedFrom).toBeUndefined();
  }),
);

test(
  "a name that is not among the changed files gets no picture",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.write("login.ts", "new");
    yield* run.end("build", { changedFiles: ["login.ts"] });
    yield* run.begin("review");
    yield* run.write("notes of the review.md", "put back at its end");
    const names = ["package-lock.json", "../login.ts", `${run.folder}/login.ts`, "./login.ts", ""];
    for (const path of [...names, "notes of the review.md"]) {
      const none = ["notChanged", "notChanged"];
      expect(yield* bothSides(server, run.runId, path), path).toEqual(none);
      expect(yield* bothSides(server, run.runId, path, { stepId: "build" }), path).toEqual(none);
    }
    const refused = yield* Effect.flip(bothSides(server, "none", "login.ts"));
    expect(refused.reason).toBe("notFound");
  }),
);

test(
  "nobody has a picture of a removed folder",
  Effect.fnUntraced(function* (place, server) {
    const { runId, workId } = yield* withChange(place, server);
    expect(yield* bothSides(server, runId, "login.ts")).toEqual(["old", "new"]);
    yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
    yield* watchUntil(server, workId, ({ runs }) => runs[0]?.folderRemoved === true);
    expect(yield* bothSides(server, runId, "login.ts")).toEqual(["notKnown", "notKnown"]);
    expect(yield* bothSides(server, runId, "other.ts")).toEqual(["notChanged", "notChanged"]);
  }),
);

// What the app says about an earlier round of a step.
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { ended, reviewed, sentBack, started } from "./examples.ts";
import { test } from "./old-folders.ts";
import { lastStart } from "./second-path.ts";
import { pushAll, startWork, watchUntil } from "./testkit.ts";

// A chat asks for every round of its step, and one look at the files of a big project takes long.
test(
  "names the files of an earlier round, and reads what is in them only for the newest",
  Effect.fnUntraced(function* (place, server) {
    const { runId, workId } = yield* startWork(server);
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(`${(yield* lastStart(place, runId)).folder}/login.ts`, "new");
    const again = [started("build", 2), ended("build", { changedFiles: ["login.ts"] }, 2)];
    yield* pushAll(place, runId, [...reviewed, sentBack("review", 2), ...again]);
    yield* watchUntil(server, workId, ({ runs }) => {
      const build = runs[0]?.steps[0];
      return build?.round === 2 && build.state === "done";
    });
    const files = (round: number | null) =>
      Effect.map(
        server.stepDetails({ runId, stepId: "build", round }),
        ({ changedFiles }) => changedFiles,
      );
    expect(yield* files(1)).toEqual([{ path: "login.ts", how: "changed", patch: null }]);
    const newest = yield* files(2);
    expect(newest).toMatchObject([{ path: "login.ts", patch: expect.stringContaining("+new") }]);
    expect(yield* files(null)).toEqual(newest);
  }),
);

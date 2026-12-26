// The person's answer about new copies of the project: a yes to copying keys can be taken back.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  foldersOf,
  isOver,
  makePlace,
  onThisComputer,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, write } from "./folderTestkit.ts";

const slow = 60_000;
const steps = [agentStep("build"), checkStep("check", "built.txt", ["build"])];

it.live(
  "copies a file with keys only as long as the person says so",
  () =>
    Effect.gen(function* () {
      const { project, told, open } = yield* makePlace({
        "The build": writes("built.txt", () => "large"),
      });
      write(project.folder, ".gitignore", ".env\n");
      write(project.folder, ".env", "KEY=made up");
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const projectId = "project-1";
          const yes = { prepareCommand: null, copyFiles: [".env"] };
          const first = yield* startWork(app, steps, [], null, yes);
          yield* until(first.workId, "first", isOver);
          expect((yield* server.getProject({ projectId })).setup).toEqual(yes);

          const no = { prepareCommand: null, copyFiles: [] };
          yield* server.saveProjectSetup({ projectId, setup: no });
          expect((yield* server.getProject({ projectId })).setup).toEqual(no);
          // The second path of the old run gets its folder now, so it gets no keys either.
          const again = { runId: first.runId, stepId: "build", kind: "redo", by: null } as const;
          yield* server.branchFrom({ ...again, note: "Smaller" });
          yield* until(first.workId, "second", isOver);
          const { workId } = yield* startWork(app, steps, [], null, no);
          yield* until(workId, "first", isOver);
        }),
      );
      expect(foldersOf(told).map((folder) => read(folder, ".env"))).toEqual([
        "KEY=made up",
        null,
        null,
      ]);
    }).pipe(onThisComputer),
  slow,
);

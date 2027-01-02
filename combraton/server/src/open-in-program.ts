// Shows a file in a program of the person's computer. A page says which one, and is never believed:
// it must lie in the folder of the run or of the project, or be one that the result of the run names.
import type { CallInput, OpenWhere } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { notFound, notNow, wrongInput } from "./errors.ts";
import { cannotLook, noFile, placeInside } from "./inside-folder.ts";
import { homeOf } from "./old-folders.ts";
import { Programs } from "./programs.ts";
import { projectFolderOf } from "./project-setup.ts";
import { Projects } from "./projects.ts";
import { placeOfRun } from "./run-changes.ts";
import { eventsOf, toldIn, withTaken } from "./run-past.ts";
import { Store } from "./store.ts";
import { findTold } from "./told-files.ts";

type Name = CallInput<"openInProgram">["path"];

const whole = Effect.fnUntraced(function* (folder: string) {
  const isThere = yield* (yield* FileSystem.FileSystem)
    .exists(folder)
    .pipe(Effect.orElseSucceed(() => false));
  return isThere ? { folder, place: folder } : yield* notFound("folder");
});

const ofRun = Effect.fnUntraced(function* (runId: string, name: Name) {
  const run = yield* (yield* Store).run(runId);
  const { kind, folder } = yield* placeOfRun(run);
  if (folder === null) {
    return yield* notNow("This run has no folder now.", "Look at its lines in Combraton.");
  }
  if (name === null) return yield* whole(folder);
  // A run in a folder of a larger repository can change files beside it, in its own copy of all.
  const isBeside = kind === "copy" && name.startsWith("../");
  const root = isBeside ? homeOf(runId, folder) : folder;
  return { folder, place: yield* placeInside(root, { from: folder, name }) };
});

const outsideOfProject = () =>
  wrongInput(
    "This file is outside of your project folder, so it does not open from here.",
    "Open it yourself.",
  );

// The names of a chat count from the top of the repository. From the project, a wrong file could open.
const ofProject = Effect.fnUntraced(function* (projectId: string, name: Name) {
  const folder = yield* projectFolderOf(projectId);
  if (name === null) return yield* whole(folder);
  const from = yield* (yield* Projects).topOf(folder);
  if (from === null) {
    return yield* notNow(
      "Nobody knows where this file is now.",
      "Look whether your project folder is there and in a git repository, and try again.",
    );
  }
  const place = yield* placeInside(folder, { from, name }).pipe(
    Effect.mapError((error) => (error.reason === "wrongInput" ? outsideOfProject() : error)),
  );
  return { folder, place };
});

const toldBy = Effect.fnUntraced(function* (runId: string, name: Name) {
  const run = yield* (yield* Store).run(runId);
  const told = toldIn(withTaken(run, yield* eventsOf(run)));
  if (name === null || !told.some(({ path }) => path === name)) {
    return yield* wrongInput(
      "The result of this run does not name this file.",
      "Pick a file from the list only.",
    );
  }
  const { state, kind, opens } = yield* findTold(name);
  if (state === "gone") return yield* notFound("file");
  if (opens === null) return yield* cannotLook();
  if (kind === "link") {
    return yield* notNow("This is a link to another place.", "Open it yourself if you trust it.");
  }
  return kind === "other" ? yield* noFile() : { folder: null, place: opens };
});

const find = (where: OpenWhere, name: Name) => {
  if (where.kind === "run") return ofRun(where.runId, name);
  if (where.kind === "told") return toldBy(where.runId, name);
  return ofProject(where.projectId, name);
};

/** Shows a file or a folder in a program. Only for a person: see `callers` in the app. */
export const openInProgram = Effect.fn("openInProgram")(function* ({
  where,
  path,
  editor,
  line,
}: CallInput<"openInProgram">) {
  const { folder, place } = yield* find(where, path);
  const isLine = path !== null && line !== null && line > 0;
  yield* (yield* Programs).show({ place, folder, editor, line: isLine ? line : null });
  return {};
});

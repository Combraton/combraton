// Says whether a run can work in a folder at all, before anything is made for it.
import * as Effect from "effect/Effect";

import { askGit, commitOf, failed, findPlace } from "./folderGit.ts";
import { refuseWithoutLfs } from "./folderLfs.ts";

/** Whether git ignores the whole folder, so that a run would find no file in it. */
const isIgnored = (folder: string) =>
  askGit({ cwd: folder, args: ["check-ignore", "--quiet", "."] }).pipe(
    Effect.map(({ exitCode }) => exitCode === 0),
  );

/** Whether a run can work in a project. Where a program is missing, it fails with what to do. */
export const inspect = Effect.fn("combraton.folders.inspect")(function* (projectFolder: string) {
  const place = yield* findPlace(projectFolder);
  if ("reason" in place) {
    if (
      /not a git repository|must be run in a work tree|cannot use bare repository/.test(
        place.reason,
      )
    )
      return "notGit";
    return yield* failed("Git refuses to work with this folder.", place.reason);
  }
  if (place.prefix !== "" && (yield* isIgnored(projectFolder))) return "notGit";
  if ((yield* commitOf(place.top, "HEAD")) === null) return "noCommit";
  yield* refuseWithoutLfs(place);
  return "ready";
});

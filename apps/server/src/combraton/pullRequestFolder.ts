// The folder that a pull request is sent from. Upstream opens one only for a branch that a folder has
// checked out, and only a hook looks at the files in it.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { failed, git, gitNames, type Place, placeOf } from "./folderGit.ts";

const ourFolders = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { worktreesDir } = yield* ServerConfig.ServerConfig;
  return path.join(worktreesDir, "combraton-pull-requests");
});

/** Removes one of ours. What cannot be removed is only logged: it changes no answer. */
const removeOurs = Effect.fnUntraced(function* ({ top }: Place, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* git({
    cwd: top,
    args: ["worktree", "remove", "--force", "--force", "--", folder],
  }).pipe(Effect.ignore({ log: true }));
  yield* fs
    .remove(path.dirname(folder), { recursive: true, force: true })
    .pipe(Effect.ignore({ log: true }));
});

/**
 * Removes the folders of ours that stayed in this project when the app was ended in the middle. For as
 * long as one is there, git does not let the person go to their branch. Only for when nothing is sent.
 */
export const removeOldFolders = Effect.fn("combraton.pullRequest.removeOldFolders")(
  function* (projectFolder: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const ours = yield* ourFolders;
    if (!(yield* fs.exists(ours))) return;
    const home = yield* fs.realPath(ours);
    const project = yield* placeOf(projectFolder);
    const args = ["worktree", "list", "--porcelain", "-z"];
    for (const line of yield* gitNames({ cwd: project.top, args })) {
      if (!line.startsWith("worktree ")) continue;
      const listed = path.normalize(line.slice("worktree ".length));
      const folder = yield* fs.realPath(listed).pipe(Effect.orElseSucceed(() => listed));
      if (path.dirname(path.dirname(folder)) === home) yield* removeOurs(project, listed);
    }
  },
  Effect.ignore({ log: true }),
);

/**
 * A folder with this branch checked out, until the scope ends. The person can be on the branch too, and
 * nothing of theirs changes. Without `hasHooks` there are no files in it.
 */
export const folderWith = Effect.fn("combraton.pullRequest.folderWith")(
  function* (project: Place, branch: string, hasHooks: boolean) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const ours = yield* ourFolders;
    yield* fs.makeDirectory(ours, { recursive: true });
    const home = yield* fs.realPath(ours);
    const folderIn = (parent: string) => path.join(parent, "files");
    const parent = yield* Effect.acquireRelease(
      fs.makeTempDirectory({ directory: home, prefix: "branch-" }),
      (made) => removeOurs(project, folderIn(made)),
    );
    const kind = hasHooks ? [] : ["--no-checkout"];
    const args = ["worktree", "add", "--quiet", "--force", ...kind, "--", folderIn(parent), branch];
    yield* git({ cwd: project.top, args });
    return folderIn(parent);
  },
  Effect.mapError((cause) => failed("The branch could not be prepared. Nothing was sent.", cause)),
);

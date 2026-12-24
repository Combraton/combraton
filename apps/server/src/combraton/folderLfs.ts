// Large files that Git LFS keeps beside git. Git itself has only a small text in place of each, and a
// run or a merge must never put that text where a person has the file.
// oxlint-disable effecttsgo/node-builtin-import -- only Node's copy can leave out some files
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { lookAt } from "./folderDisk.ts";
import { askGit, failed, type Place } from "./folderGit.ts";

/**
 * Refuses to go on where files belong to Git LFS and it cannot be used: there would be only the small
 * texts. `project` is the repository whose settings count.
 */
export const refuseWithoutLfs = Effect.fn("combraton.folders.refuseWithoutLfs")(function* (
  files: Place,
  project: Place = files,
) {
  const kinds = ["--cached", "--others", "--exclude-standard", "-z", "--", ":(attr:filter=lfs)"];
  const { stdout } = yield* askGit({ cwd: files.top, args: ["ls-files", ...kinds], cutAt: 4096 });
  if (stdout === "") return;
  const call = { cwd: project.top };
  const isThere = (yield* askGit({ ...call, args: ["lfs", "version"] })).exitCode === 0;
  const filter = ["config", "--get-regexp", "^filter\\.lfs\\.(process|smudge)$"];
  const isSetUp = (yield* askGit({ ...call, args: filter })).stdout !== "";
  if (isThere && isSetUp) return;
  const [why, mend] = isThere
    ? ["it is not set up here", "Run git lfs install"]
    : ["the program git-lfs was not found", "Install it from git-lfs.com, run git lfs install"];
  return yield* failed(
    `This project keeps large files with Git LFS, and ${why}. A run would have only a small text in place of each of them, so nothing was started or changed. ${mend} and try again.`,
  );
});

/** Copies the large files that a first path made or got, so that they stay when its folder goes. */
export const copyLargeFiles = Effect.fn("combraton.folders.copyLargeFiles")(function* (
  first: Place,
  run: Place,
  project: Place,
) {
  const storage = ({ objects }: Place) => NodePath.join(NodePath.dirname(objects), "lfs/objects");
  const from = storage(first);
  const isNew = async (file: string) =>
    (await NodeFSP.lstat(file)).isDirectory() ||
    (await lookAt(NodePath.join(storage(project), NodePath.relative(from, file)))) === null;
  yield* Effect.tryPromise({
    try: async () => {
      if ((await lookAt(from)) === null) return;
      const mode = NodeFSP.constants.COPYFILE_FICLONE;
      await NodeFSP.cp(from, storage(run), { recursive: true, mode, filter: isNew });
    },
    catch: (cause) => failed("The large files of the first path could not be copied.", cause),
  });
});

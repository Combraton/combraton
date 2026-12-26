// A project with one submodule inside another, for the tests of fetched submodules.
import * as Effect from "effect/Effect";

import { git, makeProject } from "./folderTestkit.ts";

/** Adds a repository as a submodule and commits that. */
export const addSubmodule = Effect.fn("addSubmodule")(function* (
  home: string,
  from: string,
  path: string,
) {
  yield* git(home, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", from, path);
  yield* git(home, "commit", "--quiet", "-m", `The submodule ${path}`);
});

/** A project whose submodule `libs/other` has another one in `deep`, and neither is checked out. */
export const makeNotFetched = Effect.gen(function* () {
  const { folder: home } = yield* makeProject();
  const other = yield* makeProject();
  const deep = yield* makeProject();
  yield* addSubmodule(other.folder, deep.remote, "deep");
  yield* git(other.folder, "push", "--quiet");
  yield* addSubmodule(home, other.remote, "libs/other");
  yield* git(home, "submodule", "--quiet", "deinit", "--force", "libs/other");
  return { home, remotes: [other.remote, deep.remote] };
});

/** The command that a person gives for a project with submodules, here for remotes that are folders. */
export const prepareCommand =
  "git -c protocol.file.allow=always submodule --quiet update --init --recursive";

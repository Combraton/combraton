// Links that lead out of a run's folder. A command follows one like any other path of the project, so
// `rm -rf data/*` in the copy would remove the person's real files.
// oxlint-disable effecttsgo/node-builtin-import -- used by plain functions beside `lookAt`
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { seenFrom } from "./folderDifference.ts";
import { hasCode } from "./folderDisk.ts";
import { failed, git, gitNames, type Place } from "./folderGit.ts";

/** Whether a path is a folder or something below it, by its name only. */
export const isBelow = (folder: string, path: string) => {
  const way = NodePath.relative(folder, path);
  return way.split(NodePath.sep)[0] !== ".." && !NodePath.isAbsolute(way);
};

/** Where a path really is, over all links, or `null` when it leads nowhere. */
export const realPlace = (path: string) =>
  NodeFSP.realpath(path).catch((error: unknown) => {
    if (hasCode(error, "ENOENT", "ENOTDIR", "ELOOP")) return null;
    throw error;
  });

/**
 * Whether a place holds a program, as the one that `.venv/bin/python` leads to. Some do not start from
 * another place, so links to them stay in what the person ticked. That is a hole we leave on purpose:
 * a command can still write into this one file, but not into anything beside it.
 */
export const isProgram = async (place: string) => {
  const found = await NodeFSP.stat(place);
  return found.isFile() && (found.mode & 0o111) !== 0;
};

/** The real file or folder outside of `top` that a path leads to, or `null` when there is none. */
const placeOutside = async (top: string, path: string) => {
  const place = await realPlace(path);
  if (place === null || isBelow(top, place)) return null;
  const found = await NodeFSP.stat(place);
  // Nobody loses anything in a device like `/dev/null`.
  return found.isFile() || found.isDirectory() ? place : null;
};

/** The links in a tree or commit, by their paths, each with the name of its content. */
export const linksIn = Effect.fn("combraton.folders.linksIn")(function* (
  place: Place,
  tree: string,
) {
  const files = yield* gitNames({ cwd: place.top, args: ["ls-tree", "-r", "-z", tree] });
  return new Map(
    files
      .filter((line) => line.startsWith("120000 "))
      .map((line) => [line.slice(line.indexOf("\t") + 1), line.split(/[ \t]/, 3)[2] ?? ""]),
  );
});

type Links = Effect.Success<ReturnType<typeof linksIn>>;

const look = (name: string, find: () => Promise<string | null>) =>
  Effect.tryPromise({
    try: find,
    catch: (cause) => failed(`Nobody can tell where this link leads: ${name}`, cause),
  });

/** Refuses to begin a run when one of these links in its folder leads to real files outside. */
export const refuseLinksOut = Effect.fn("combraton.folders.refuseLinksOut")(function* (
  run: Place,
  links: readonly string[],
  committed: Links,
  /** Also for links that the person ticked. Those to a program may stay. */
  areTicked = false,
) {
  for (const link of links) {
    const name = seenFrom(run, link);
    const place = yield* look(name, () => placeOutside(run.top, NodePath.join(run.top, link)));
    if (place === null) continue;
    if (areTicked && (yield* look(name, async () => ((await isProgram(place)) ? place : null))))
      continue;
    const how = committed.has(link)
      ? "let git forget and ignore it (git rm --cached, then .gitignore), and commit that"
      : "let git ignore it (.gitignore)";
    return yield* failed(
      `The link ${name} leads to ${place}, outside of the copy that a run works in. A command in the run could change the real files there. Remove the link, or ${how}. When git ignores it, you can tick it to give a run a copy of what it leads to.`,
    );
  }
});

/**
 * Refuses to begin a run when the commit that its branch stands on has such a link and the files do
 * not. `git checkout` would bring it back.
 */
export const refuseCommittedLinks = Effect.fn("combraton.folders.refuseCommittedLinks")(function* (
  run: Place,
  links: Links,
  committed: Links,
) {
  for (const [link, content] of committed) {
    // That one is on the disk, where it was looked at already.
    if (links.get(link) === content) continue;
    const text = yield* git({ cwd: run.top, args: ["cat-file", "blob", content] });
    const name = seenFrom(run, link);
    const place = yield* look(name, () =>
      placeOutside(run.top, NodePath.resolve(run.top, NodePath.dirname(link), text)),
    );
    if (place === null) continue;
    return yield* failed(
      `The last commit still has the link ${name}, which leads to ${place}, outside of the copy that a run works in. A command in the run could bring it back and change the real files there. Commit that the link is gone.`,
    );
  }
});

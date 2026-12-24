// Links that lead out of a run's folder. A command follows one like any other path of the project, so
// `rm -rf data/*` in the copy would remove the person's real files.
// oxlint-disable effecttsgo/node-builtin-import -- used by plain functions beside `lookAt`
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { seenFrom } from "./folderDifference.ts";
import { hasCode } from "./folderDisk.ts";
import { failed, gitNames, type Place } from "./folderGit.ts";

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

/** The real file or folder outside of `top` that a link leads to, or `null` when there is none. */
const placeOutside = async (top: string, link: string) => {
  const place = await realPlace(NodePath.join(top, link));
  if (place === null || isBelow(top, place)) return null;
  const found = await NodeFSP.stat(place);
  // Nobody loses anything in a device like `/dev/null`.
  return found.isFile() || found.isDirectory() ? place : null;
};

/** The links in a tree, by their paths. */
export const linksIn = Effect.fn("combraton.folders.linksIn")(function* (
  place: Place,
  tree: string,
) {
  const files = yield* gitNames({ cwd: place.top, args: ["ls-tree", "-r", "-z", tree] });
  return files
    .filter((line) => line.startsWith("120000 "))
    .map((line) => line.slice(line.indexOf("\t") + 1));
});

/** Refuses to begin a run when one of these links in its folder leads to real files outside. */
export const refuseLinksOut = Effect.fn("combraton.folders.refuseLinksOut")(function* (
  run: Place,
  project: Place,
  links: readonly string[],
  isFine: (place: string) => Promise<boolean> = () => Promise.resolve(false),
) {
  for (const link of links) {
    const place = yield* Effect.tryPromise({
      try: async () => {
        const outside = await placeOutside(run.top, link);
        return outside === null || (await isFine(outside)) ? null : outside;
      },
      catch: (cause) =>
        failed(`Nobody can tell where this link leads: ${seenFrom(project, link)}`, cause),
    });
    if (place === null) continue;
    return yield* failed(
      `The link ${seenFrom(project, link)} leads to ${place}, outside of the copy that a run works in. A command in the run could change the real files there. Remove the link, or let git forget and ignore it (git rm --cached, then .gitignore).`,
    );
  }
});

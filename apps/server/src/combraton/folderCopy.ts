// Copies the ignored files that the person ticked into a run's folder, and none of the links that lead
// out of the project: a run must not reach the real files behind them.
// oxlint-disable effecttsgo/node-builtin-import -- only Node's copy keeps relative links as they are
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { hasCode } from "./folderDisk.ts";
import { failed, ignoredOf, type Place } from "./folderGit.ts";
import { isBelow, realPlace } from "./folderLinks.ts";

const isRunnerError = Schema.is(RunnerError);

// What links may lead to. The files of the project itself have no limit.
const mostFiles = 200_000;
const mostGigabytes = 5;

const tooMuch = (name: string) =>
  failed(
    `${name} leads to more than can be copied: over ${mostFiles.toLocaleString("en-US")} files, over ${mostGigabytes} GB, or in a circle. Do not tick it in the list of files to copy.`,
  );

/** One file or folder to copy. */
interface Copy {
  /** What the person ticked. */
  readonly name: string;
  readonly from: string;
  readonly to: string;
  /** Relative links that stay in this folder are still right in the copy. */
  readonly within: string;
  /** The places outside of the project that links led to on the way here. */
  readonly over: readonly string[];
}

/**
 * Whether a link in a ticked folder leads to a program, as the one to python in `.venv/bin` does. Some
 * programs do not start from another place, so such a link stays.
 */
const isProgram = async (text: string, place: string) => {
  const found = await NodeFSP.stat(place);
  return NodePath.isAbsolute(text) && found.isFile() && (found.mode & 0o111) !== 0;
};

/** Copies one file or folder and all below it. Gives the links to look at, and what is still to copy. */
const copyOne = async (
  { name, from, to, within, over }: Copy,
  countOutside: (size: number) => void,
) => {
  const kept: string[] = [];
  const next: Copy[] = [];
  // What was ticked is never kept as a link, wherever it leads.
  const staysRight = (link: string, text: string) =>
    link !== from &&
    !NodePath.isAbsolute(text) &&
    isBelow(within, NodePath.join(NodePath.dirname(link), text));
  const filter = async (file: string, copy: string) => {
    const found = await NodeFSP.lstat(file);
    if (found.isSymbolicLink()) {
      const text = await NodeFSP.readlink(file);
      const place = staysRight(file, text) ? null : await realPlace(file);
      if (place === null) kept.push(copy);
      else if (file !== from && (await isProgram(text, place))) return true;
      else if (over.includes(place) || isBelow(place, copy)) throw tooMuch(name);
      else next.push({ name, from: place, to: copy, within: place, over: [...over, place] });
      return place === null;
    }
    if (over.length > 0) countOutside(found.isFile() ? found.size : 0);
    return found.isFile() || found.isDirectory();
  };
  await NodeFSP.cp(from, to, {
    recursive: true,
    force: false,
    preserveTimestamps: true,
    verbatimSymlinks: true,
    mode: NodeFSP.constants.COPYFILE_FICLONE,
    filter,
  }).catch((error: unknown) => {
    // The person may have deleted it since they were asked.
    if (!hasCode(error, "ENOENT")) throw error;
  });
  return { kept, next };
};

/** Copies what is at a path, and everything that links there lead to. Gives the links to look at. */
const copyAll = async (first: Copy) => {
  let [files, bytes] = [0, 0];
  const countOutside = (size: number) => {
    files += 1;
    bytes += size;
    if (files > mostFiles || bytes > mostGigabytes * 1024 ** 3) throw tooMuch(first.name);
  };
  const kept: string[] = [];
  const waiting = [first];
  for (const copy of waiting) {
    const done = await copyOne(copy, countOutside);
    kept.push(...done.kept);
    waiting.push(...done.next);
  }
  return kept;
};

const isPlain = (name: string) =>
  !name.startsWith("/") && !/^[a-z]:/i.test(name) && !name.split(/[\\/]/).includes("..");

/**
 * Copies the ignored files that the person allowed, and no other file. Gives their names, and the
 * links in the copies that must not lead out, all as seen from the top of the repository.
 */
export const copyIgnored = Effect.fn("combraton.folders.copyIgnored")(function* (
  project: Place,
  run: Place,
  names: readonly string[],
) {
  const from = NodePath.join(project.top, project.prefix);
  const allowed = yield* ignoredOf(from, names.filter(isPlain));
  const links = yield* Effect.forEach(allowed, (name) =>
    Effect.tryPromise({
      try: () =>
        copyAll({
          name,
          from: NodePath.join(from, name),
          to: NodePath.join(run.top, project.prefix, name),
          within: project.top,
          over: [],
        }),
      catch: (cause) =>
        isRunnerError(cause) ? cause : failed(`This file could not be copied: ${name}`, cause),
    }),
  );
  const copied = allowed.map((name) =>
    NodePath.normalize(`${project.prefix}${name}`).replace(/\/$/, ""),
  );
  return { copied, links: links.flat().map((link) => NodePath.relative(run.top, link)) };
});

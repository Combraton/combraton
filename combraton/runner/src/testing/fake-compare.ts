// How the fake folders tell two moments of a run apart. A moved file is one with exactly the same
// text, and every patch has one part with all lines of the file.
import type { PictureSide, RunFilePicture } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { RunnerError } from "../errors.ts";
import type { FileDifference, FileLines, Moment, PictureAsked } from "../folders.ts";
import { filesAt } from "./file-points.ts";
import { changedNames, type Files, readKeptFiles } from "./folder-files.ts";

const linesIn = (text: string | undefined) =>
  text === undefined || text === "" ? [] : text.replace(/\n$/, "").split("\n");

/** Every file that is different, a moved one by its new path. */
export const differencesOf = (before: Files, now: Files): readonly FileDifference[] => {
  const names = changedNames(before, now);
  const gone = names.filter((name) => !now.has(name));
  const movedTo = new Map<string, string>();
  for (const path of names.filter((name) => !before.has(name) && now.get(name) !== "")) {
    const from = gone.find((name) => before.get(name) === now.get(path) && !movedTo.has(name));
    if (from !== undefined) movedTo.set(from, path);
  }
  const movedFrom = new Map([...movedTo].map(([from, path]) => [path, from]));
  return names
    .filter((name) => !movedTo.has(name))
    .map((path) => {
      const from = movedFrom.get(path);
      if (from !== undefined) {
        return { path, movedFrom: from, how: "renamed", added: 0, removed: 0 };
      }
      const how = !before.has(path) ? "added" : !now.has(path) ? "removed" : "changed";
      const [removed, added] = [linesIn(before.get(path)), linesIn(now.get(path))];
      return { path, how, added: added.length, removed: removed.length };
    });
};

/** The lines of one of those files. */
export const fileLines = (before: Files, now: Files, path: string): FileLines | null => {
  const file = differencesOf(before, now).find((one) => one.path === path);
  if (file === undefined) return null;
  const [old, fresh] = [before.get(file.movedFrom ?? path), now.get(path)];
  const [removed, added] = [linesIn(old), linesIn(fresh)];
  const hasLines = file.how !== "renamed" && removed.length + added.length > 0;
  const signed = [...removed.map((line) => `-${line}`), ...added.map((line) => `+${line}`)];
  const hunk = `@@ -1,${removed.length} +1,${added.length} @@`;
  return {
    ...file,
    patch: hasLines ? [hunk, ...signed, ""].join("\n") : null,
    noLines: hasLines ? null : "sameText",
    isCut: false,
    bytesBefore: old?.length ?? null,
    bytesNow: fresh?.length ?? null,
  };
};

/** One side of such a file. Every text is a picture here, so that a test can read back which one it is. */
export const pictureOf = (
  { before, now }: Record<PictureSide, Files>,
  { path, side }: Pick<PictureAsked, "path" | "side">,
): RunFilePicture | null => {
  const file = differencesOf(before, now).find((one) => one.path === path);
  if (file === undefined) return null;
  const text = side === "now" ? now.get(path) : before.get(file.movedFrom ?? path);
  if (text === undefined) return { noPicture: "notThere", width: null, height: null, bytes: null };
  return { type: "image/png", width: 1, height: 1, bytes: text.length, data: btoa(text) };
};

/** The files of a moment. `states` are those that an answer gave a name before. */
export const filesOf = Effect.fn("filesOf")(function* (
  moment: Moment,
  how: { readonly folder: string; readonly start: Files; readonly states: Map<string, Files> },
) {
  if (moment === "start") return how.start;
  if (moment === "now") return yield* readKeptFiles(how.folder);
  if (!("state" in moment)) return yield* filesAt(moment);
  const found = how.states.get(moment.state);
  if (found !== undefined) return found;
  return yield* new RunnerError({ why: "notFound", message: "No files had this name." });
});

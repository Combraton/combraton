// What the page says of changed files: only what the server has told, never a guess.
import { showSigns } from "@combraton/drawing";
import type { RunFile, RunFileLines, RunPlace } from "@combraton/drawing/views";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** "1 file" or "2,431 files", so that also a large number can be read. */
export const many = (count: number, one: string): string =>
  `${number.format(count)} ${count === 1 ? one : `${one}s`}`;

/** The name of a file, and the folder it is in, or "" for one at the top. */
export function nameAndFolder(path: string): { readonly name: string; readonly folder: string } {
  const end = path.lastIndexOf("/");
  return {
    name: showSigns(path.slice(end + 1)),
    folder: showSigns(path.slice(0, Math.max(0, end))),
  };
}

/** Whether a file is a picture, by its name. */
export const isPicture = (path: string): boolean =>
  /\.(?:avif|bmp|gif|heic|ico|jpe?g|png|tiff?|webp)$/i.test(path);

type Counted = Pick<RunFile, "added" | "removed">;

/** What stands in the place of the numbers when nobody can count the lines, else `null`. */
export function noNumbers({
  path,
  added,
  removed,
  inLfs,
}: Counted & Pick<RunFile, "path" | "inLfs">) {
  if (added !== null || removed !== null) return null;
  return isPicture(path) ? "Picture" : inLfs ? "Git LFS" : "Not text";
}

/** "+24 −9", without a side on which nothing is. */
export const linesShort = ({ added, removed }: Counted): string =>
  [
    ...(added ? [`+${number.format(added)}`] : []),
    ...(removed ? [`−${number.format(removed)}`] : []),
  ].join(" ");

/** The same for a screen reader: "24 lines added, 9 removed". */
export function linesLong({ added, removed }: Counted): string {
  if (!added) return removed ? `${many(removed, "line")} removed` : "";
  return `${many(added, "line")} added${removed ? `, ${number.format(removed)} removed` : ""}`;
}

/** "41 KB", in the unit that says the most. */
export function sized(bytes: number): string {
  if (bytes < 1024) return many(bytes, "byte");
  if (bytes < 1024 ** 2) return `${number.format(Math.round(bytes / 1024))} KB`;
  return `${number.format(bytes / 1024 ** 2)} MB`;
}

/** How large a file was and is, as far as that is known. */
export function sizeWords({
  bytesBefore,
  bytesNow,
}: Pick<RunFileLines, "bytesBefore" | "bytesNow">): string {
  if (bytesBefore === null) return bytesNow === null ? "" : `It has ${sized(bytesNow)}.`;
  if (bytesNow === null) return `It had ${sized(bytesBefore)}.`;
  return `It had ${sized(bytesBefore)} and has ${sized(bytesNow)} now.`;
}

/** For a changed file whose lines were not found. Nobody may read that as "nothing changed". */
export const cannotShow = "This file changed, but its lines cannot be shown here.";

/** Why there are no lines to show. */
export function noLinesWords(why: NonNullable<RunFileLines["noLines"]>, path: string): string {
  switch (why) {
    case "notText":
      return `This ${isPicture(path) ? "is a picture" : "file is not text"}, so there are no lines to show.`;
    case "tooLarge":
      return "This file is too large to look at here.";
    case "sameText":
      return "Its text is the same as at the start.";
    case "inLfs":
      return "This file is in Git LFS. Git itself has only a small text in its place, so there is nothing to show here.";
    case "notChanged":
      return "This file is again as it was at the start of the run.";
    case "notKnown":
      if (isPicture(path)) return "Nobody kept this picture, so it cannot be shown.";
      return "Nobody kept what this file was before, so its changed lines are not known.";
  }
}

/** What the lines alone do not tell: the old name of a file, or that it is gone. */
export function howWords({
  how,
  movedFrom,
}: Partial<Pick<RunFileLines, "how" | "movedFrom">>): string {
  if (how === "removed") return "This file was deleted.";
  return movedFrom === undefined ? "" : `Its name was ${showSigns(movedFrom)}.`;
}

/** Where the files of a run are, and what that means for the person's own folder. */
export function placeWords(
  { kind, folder }: RunPlace,
  { hasFiles, paths }: { readonly hasFiles: boolean; readonly paths: number },
): string {
  if (kind === "removed") {
    return "The folder of this run was removed. You can still read what it changed, but not open it.";
  }
  if (kind === "project") {
    const gone = " Its project is not in the app any more, so nothing opens from here.";
    return `These changes were merged into your folder. The lines are those of the run, so they can differ where a file changed since.${folder === null ? gone : ""}`;
  }
  const what = hasFiles ? "These files are in the run’s" : "The run works in its";
  const until = paths > 1 ? "until you take one of the paths" : "until you press Merge";
  return `${what} own copy of the folder. Your folder stays as it is ${until}.`;
}

/** What opening something of this place means. */
export const openedWords = ({ kind }: RunPlace): string =>
  kind === "project"
    ? "This opens your own folder, as it is since the merge."
    : "This opens the run’s own copy. What you change there becomes part of this run, and the run can undo it.";

/** What stands below a list: what it leaves out, and whose the person's own changes are. */
export function belowWords(
  { count, shown }: { readonly count: number; readonly shown: number },
  place: RunPlace["kind"] | null,
): string {
  const cut = `Only the first ${number.format(shown)} of ${many(count, "file")} are listed.`;
  return [
    ...(shown < count ? [cut] : []),
    "Files that git ignores are not listed.",
    ...(place === "copy" && count > 0
      ? ["What you change in the copy yourself stands beside the step that worked last."]
      : []),
  ].join(" ");
}

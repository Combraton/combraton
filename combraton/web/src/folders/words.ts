// What the list of old folders says about each piece of work, and what is ticked in it.
import type { FolderHolds, OldFolders } from "@combraton/drawing/views";

import { momentOf } from "../step/times.ts";

type Work = Pick<OldFolders, "folders">;

const countOf = ({ folders }: Work, what: FolderHolds) =>
  folders.filter(({ holds }) => holds === what).length;

/** Only work whose changes are all in the person's folder is ticked before they look at it. */
export const isTickedAtFirst = (work: Work): boolean =>
  countOf(work, "merged") > 0 &&
  work.folders.every(({ holds }) => holds === "merged" || holds === "nothing");

/** Whether removing the folders of this work can take something away that is nowhere else. */
export const canLose = ({ folders }: Work): boolean =>
  folders.some(({ holds }) => holds !== "merged" && holds !== "nothing");

/** Whether the changes of a work are in the person's folder, and what would be gone. */
export function folderWords(work: Work): string {
  const [merged, changes] = [countOf(work, "merged"), countOf(work, "changes")];
  const hasMerge = merged > 0 || countOf(work, "changedSince") > 0;
  const sentences = [
    merged > 0 ? "Its changes are in your folder." : "",
    countOf(work, "changedSince") > 0
      ? "It is in your folder, but its files were changed again after that. Those changes would be gone."
      : "",
    changes === 0
      ? ""
      : !hasMerge
        ? "Not in your folder yet. Its changes would be gone."
        : changes === 1
          ? "Another run of it is not in your folder. The changes of that run would be gone."
          : `${changes} other runs of it are not in your folder. Their changes would be gone.`,
    countOf(work, "unknown") > 0
      ? "Nobody can say whether all of its changes are in your folder. They could be gone."
      : "",
    countOf(work, "rest") > 0 ? "A part of its folder is left from an earlier try." : "",
  ].filter((sentence) => sentence !== "");
  // As `noFileChanged` says it, but the list is about the work of all projects, so "this" names none.
  return sentences.length > 0
    ? sentences.join(" ")
    : "No file was changed in its project's folder.";
}

const units = [
  ["GB", 1e9],
  ["MB", 1e6],
] as const;

/** A size for a person: "1.2 GB", "340 MB" or "less than 1 MB". */
export function sizeWords(bytes: number | null): string {
  if (bytes === null) return "size not known";
  const [name, size] = units.find((unit) => bytes >= unit[1]) ?? [];
  if (name === undefined || size === undefined) return "less than 1 MB";
  const amount = bytes / size;
  return `${amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10} ${name}`;
}

/** How many folders these works have together. */
export const countIn = (works: readonly Work[]): number =>
  works.reduce((sum, { folders }) => sum + folders.length, 0);

/** What the folders of these works take together, or `null` when one of them is not known. */
export const bytesOf = (works: readonly Work[]): number | null =>
  works
    .flatMap(({ folders }) => folders)
    .reduce<number | null>(
      (sum, { bytes }) => (sum === null || bytes === null ? null : sum + bytes),
      0,
    );

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });

/** When a work ended, where that can be read, and how much its folders take. */
export function factsOf(work: OldFolders): string {
  const endedAt = momentOf(work.endedAt);
  const ended = endedAt === null ? "Ended" : `Ended ${day.format(endedAt)}`;
  return `${ended}, ${sizeWords(bytesOf([work]))}`;
}

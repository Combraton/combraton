// Which steps changed a file, also when it had another name at the time.
import type { FileDifference } from "@combraton/runner";

import type { FileWork } from "./file-works.ts";

/** What a work changed, found by the name that a file had after it and by the one before. */
export interface Changed {
  readonly after: ReadonlyMap<string, FileDifference>;
  readonly before: ReadonlyMap<string, FileDifference>;
}

/** A work with what it changed, or `null` where nobody can compare its two moments any more. */
export interface Claim {
  readonly work: FileWork;
  readonly changed: Changed | null;
}

/** A work that changed a file, and the name that the file had in it. */
export interface Part {
  readonly work: FileWork;
  readonly path: string;
  /** The name before that work, when it moved the file. */
  readonly movedFrom?: string | undefined;
}

/** The differences between two moments, ready to look a file up by its name. */
export const changedBetween = (files: readonly FileDifference[]): Changed => ({
  after: new Map(files.map((file) => [file.path, file])),
  before: new Map(files.flatMap((file) => (file.movedFrom ? [[file.movedFrom, file]] : []))),
});

type Name = Pick<FileDifference, "path" | "movedFrom">;

/** Whether the work itself told of this file. One without names never told of any. */
const isTold = ({ names }: FileWork, { path, movedFrom }: Name) =>
  names === null || names.includes(path) || (movedFrom !== undefined && names.includes(movedFrom));

/**
 * The works that changed a file, the first one first. A file that is there is followed back from its
 * name of now, and one that was removed is followed on from its name at the start.
 */
export function partsOf(
  claims: readonly Claim[],
  file: Name & Partial<Pick<FileDifference, "how">>,
): readonly Part[] {
  const isRemoved = file.how === "removed";
  const parts: Part[] = [];
  let name = file.path;
  for (const { work, changed } of isRemoved ? claims : claims.toReversed()) {
    const found = changed?.after.get(name) ?? changed?.before.get(name);
    if (found !== undefined) {
      const { path, movedFrom } = found;
      if (isTold(work, found)) parts.push({ work, path, movedFrom });
      if (isRemoved) name = found.path;
      else if (found.path === name) name = found.movedFrom ?? name;
    } else if (changed === null && work.names !== null && isTold(work, { ...file, path: name })) {
      parts.push({ work, path: name });
    }
  }
  return isRemoved ? parts : parts.toReversed();
}

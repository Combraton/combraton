// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The change of one file in what an answer of a chat changed, and what to say where there are no lines
// to show.
import {
  type TurnDiffSection,
  turnDiffSections,
} from "@combraton-base/client-runtime/state/thread-repositories";
import {
  CHECKPOINT_DIFF_TRUNCATED_MARKER,
  type OrchestrationGetTurnDiffResult,
} from "@combraton-base/contracts";
import { firstChangedLine, firstLines } from "@combraton/drawing";
import type { AnswerFile, ShownLines } from "@combraton/web/chat-files";
import { cannotShow } from "@combraton/web/file-words";
import type { FileDiffMetadata } from "@pierre/diffs";

import { getRenderablePatchSections, resolveFileDiffPath } from "../lib/diffRendering";

const kinds: Readonly<Record<FileDiffMetadata["type"], NonNullable<ShownLines["how"]>>> = {
  new: "added",
  deleted: "removed",
  change: "changed",
  "rename-pure": "renamed",
  "rename-changed": "renamed",
};

// Each line of a change has a sign in front, so only the head of a file begins with these words. The
// `m` of a pattern would also begin a line after a lone carriage return, which can stand in a file.
const oneByOne = (section: TurnDiffSection): readonly TurnDiffSection[] =>
  section.diff.split(/(?<=\n)(?=diff --git )/).map((diff) => ({ ...section, diff }));

function fileIn(part: TurnDiffSection | undefined, path: string): FileDiffMetadata | null {
  const drawn = part && getRenderablePatchSections([part], "combraton-turn");
  const file = drawn?.kind === "files" ? drawn.files[0] : undefined;
  return file !== undefined && resolveFileDiffPath(file) === path ? file : null;
}

function find(sections: readonly TurnDiffSection[], path: string) {
  for (const parts of sections.map(oneByOne)) {
    for (const [at, part] of parts.entries()) {
      const file = fileIn(part, path);
      if (file === null) continue;
      const next = parts[at + 1];
      // A file that became a link is written as one that went and, right after it, one that came.
      return next === undefined || fileIn(next, path) === null
        ? { file, text: part.diff }
        : { file: { ...file, type: "change" as const }, text: part.diff + next.diff };
    }
  }
  return null;
}

const nothing = { patch: null, noLines: null, isCut: false, firstLine: null } as const;

type Counted = Pick<AnswerFile, "path" | "added" | "removed">;

/** Why git wrote no lines. It is said only where git tells it, never because nothing was found. */
function whyNone(text: string, { type }: FileDiffMetadata, { added, removed }: Counted): string {
  const isNew = type === "new" ? "This file is new. " : "";
  if (text.includes("\nBinary files "))
    return `${isNew}There are no lines to show, because it is not text.`;
  if (type === "rename-pure") return "Nothing in it changed.";
  if (added || removed) return cannotShow;
  if (type === "new") return `${isNew}Nothing is in it.`;
  if (type === "deleted") return "It was empty.";
  return text.includes("\nold mode ") ? "Its text is the same as before." : cannotShow;
}

function linesOf(text: string, file: FileDiffMetadata, counted: Counted) {
  const isWhole = !text.endsWith(CHECKPOINT_DIFF_TRUNCATED_MARKER);
  const start = firstLines({ text: text.replace(CHECKPOINT_DIFF_TRUNCATED_MARKER, ""), isWhole });
  if (start !== null) {
    // The server cuts what one answer changed, so a file with few lines can be cut too.
    const note = isWhole
      ? file.type === "new" && !start.isCut
        ? "This file is new."
        : null
      : "This answer changed very much, so only the beginning of this file is known.";
    return { note, ...start, noLines: null, firstLine: firstChangedLine(start.patch) };
  }
  if (!isWhole) return { ...nothing, note: "This change is too large to show here." };
  return { ...nothing, note: whyNone(text, file, counted) };
}

/** The change of this file, in the words and with the lines that the list of files shows. */
export function changeOfFile(
  diff: OrchestrationGetTurnDiffResult,
  { path, added, removed }: Counted,
): ShownLines {
  const about = { path, added, removed, bytesBefore: null, bytesNow: null };
  const sections = turnDiffSections(diff, "");
  const found = find(sections, path);
  if (found === null) {
    const isCut = sections.some((one) => one.diff.endsWith(CHECKPOINT_DIFF_TRUNCATED_MARKER));
    const note = isCut ? "This change is too large to show here." : cannotShow;
    return { ...about, ...nothing, how: null, note };
  }
  const { file, text } = found;
  const { note, ...lines } = linesOf(text, file, { path, added, removed });
  const isMoved = file.prevName !== undefined && file.prevName !== file.name;
  return {
    ...about,
    ...lines,
    how: kinds[file.type],
    ...(isMoved ? { movedFrom: file.prevName } : {}),
    ...(note === null ? {} : { note }),
  };
}

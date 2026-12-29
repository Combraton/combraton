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
import type { FileDiffMetadata } from "@pierre/diffs";

import { getRenderablePatchSections, resolveFileDiffPath } from "../lib/diffRendering";

const kinds: Readonly<Record<FileDiffMetadata["type"], NonNullable<ShownLines["how"]>>> = {
  new: "added",
  deleted: "removed",
  change: "changed",
  "rename-pure": "renamed",
  "rename-changed": "renamed",
};

// Each line of a change has a sign in front, so only the head of a file begins with these words.
const oneByOne = (section: TurnDiffSection): readonly TurnDiffSection[] =>
  section.diff.split(/^(?=diff --git )/m).map((diff) => ({ ...section, diff }));

function find(sections: readonly TurnDiffSection[], path: string) {
  for (const section of sections.flatMap(oneByOne)) {
    const drawn = getRenderablePatchSections([section], "combraton-turn");
    const file = drawn?.kind === "files" ? drawn.files[0] : undefined;
    if (file !== undefined && resolveFileDiffPath(file) === path)
      return { file, text: section.diff };
  }
  return null;
}

const nothing = { patch: null, noLines: null, isCut: false, firstLine: null } as const;

function linesOf(text: string, file: FileDiffMetadata) {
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
  const isSame = file.type === "rename-pure";
  const why = "There are no lines to show, because it is empty or not text.";
  const what = file.type === "new" ? "This file is new. " : "";
  return { ...nothing, note: isSame ? "Nothing in it changed." : `${what}${why}` };
}

/** The change of this file, in the words and with the lines that the list of files shows. */
export function changeOfFile(
  diff: OrchestrationGetTurnDiffResult,
  { path, added, removed }: Pick<AnswerFile, "path" | "added" | "removed">,
): ShownLines {
  const about = { path, added, removed, bytesBefore: null, bytesNow: null };
  const sections = turnDiffSections(diff, "");
  const found = find(sections, path);
  if (found === null) {
    const isCut = sections.some((one) => one.diff.endsWith(CHECKPOINT_DIFF_TRUNCATED_MARKER));
    const note = isCut
      ? "This change is too large to show here."
      : "The change of this file could not be found.";
    return { ...about, ...nothing, how: null, note };
  }
  const { file, text } = found;
  const { note, ...lines } = linesOf(text, file);
  const isMoved = file.prevName !== undefined && file.prevName !== file.name;
  return {
    ...about,
    ...lines,
    how: kinds[file.type],
    ...(isMoved ? { movedFrom: file.prevName } : {}),
    ...(note === null ? {} : { note }),
  };
}

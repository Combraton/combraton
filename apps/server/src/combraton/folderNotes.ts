// Finds swaps that were cut off, by a crash or a power cut, and undoes them.
// oxlint-disable effecttsgo/node-builtin-import -- a note must be on the disk itself, not in a cache
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import { writeWhole } from "./folderDisk.ts";
import { failed, type Place } from "./folderGit.ts";
import { mergedFile, writeMerged } from "./folderMerged.ts";
import { finishSwap, SwapNote, undoSwap } from "./folderSwap.ts";

const NoteText = Schema.fromJsonString(SwapNote);
const encodeNote = Schema.encodeSync(NoteText);
const decodeNote = Schema.decodeUnknownEffect(NoteText);

/** The folders that hold the new and the old files during a swap begin like this. */
export const workPrefix = ".combraton-";

const noteOf = (home: string) => NodePath.join(home, "merge.json");

/** Writes the note of a swap beside the run's folder. A note is there completely or not at all. */
export const writeNote = (home: string, note: SwapNote) =>
  writeWhole(noteOf(home), encodeNote(note));

const readNote = Effect.fnUntraced(
  function* (home: string) {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(noteOf(home)))) return null;
    const note = yield* fs.readFileString(noteOf(home)).pipe(Effect.flatMap(decodeNote));
    // The work folder is deleted in the end, so it must be one of ours.
    const isOurs =
      NodePath.dirname(note.work) === note.top &&
      NodePath.basename(note.work).startsWith(workPrefix);
    return isOurs ? note : yield* failed(`This note is wrong: ${noteOf(home)}`);
  },
  Effect.mapError((cause) => failed("The note of a merge that was cut off cannot be read.", cause)),
);

const forgetNote = Effect.fnUntraced(function* (home: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.remove(noteOf(home));
  // Only our notes were left there when the run was removed meanwhile. A full folder stays.
  const left = yield* fs.readDirectory(home);
  if (left.every((name) => name === mergedFile)) yield* fs.remove(home, { recursive: true });
});

/** Old files that had to stay in a work folder. */
interface Left {
  readonly sentence: string;
  /** The folder with them when the new files are in place. `null` when they are not. */
  readonly kept: string | null;
}

/**
 * Undoes what a swap left behind, or clears up when it was done. It says when old files had to stay
 * in the work folder, and forgets them once the person was told.
 */
const settle = Effect.fn("combraton.folders.settle")(
  function* (home: string, note: SwapNote, why: "start" | "write" | "remove") {
    const fs = yield* FileSystem.FileSystem;
    // The disk with the project may be away for now. The note must wait for it.
    if (!(yield* fs.exists(note.top))) {
      if (why === "remove") return null;
      const sentence = `Files were being written into ${note.top} when it stopped, and this folder is gone. Connect its disk and try again.`;
      return { sentence, kept: null } satisfies Left;
    }
    const work = () => (note.isDone ? finishSwap(note) : undoSwap(note));
    const catchAll = (cause: unknown) => failed("The old files could not be looked at.", cause);
    const left = yield* Effect.tryPromise({ try: work, catch: catchAll });
    const where = NodePath.join(note.work, "old");
    const kept = note.isDone && left.paths.length > 0 ? where : null;
    const { merges: tree } = note;
    if (note.isDone && tree !== undefined) {
      // Before the note goes, so that at every moment one of the two says what happened.
      const catchDisk = (cause: unknown) => failed("The merge could not be noted.", cause);
      yield* Effect.tryPromise({
        try: () => writeMerged(home, { tree, folder: note.top, kept }),
        catch: catchDisk,
      });
    }
    if (left.paths.length === 0) {
      yield* fs.remove(note.work, { recursive: true, force: true }).pipe(Effect.ignore);
    }
    if (left.paths.length === 0 || (why !== "start" && !left.canRetry)) yield* forgetNote(home);
    if (left.paths.length === 0) return null;
    const what = note.isDone
      ? "The new files are in place, but some old ones were saved once more in that moment."
      : "Writing the files stopped halfway, and not everything could be put back.";
    const help = left.canRetry ? " Make the folder writable and try again." : "";
    const sentence = `${what}${help} These old files are in ${where}: ${left.paths.join(", ")}`;
    return { sentence, kept } satisfies Left;
  },
  Effect.mapError((cause) => failed("A merge that was cut off could not be undone.", cause)),
);

/** Whether a note waits there, for example for the disk of the project. */
export const hasNote = (home: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.exists(noteOf(home)));

/**
 * Whether a merge of a run left its note or its record, so that files may be in a person's folder. The
 * folder of the run itself may be gone. Without `home` nobody can say it any more.
 */
export const mayBeMerged = Effect.fnUntraced(function* (home: string) {
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(home))) return yield* failed(`Nothing is left of this run: ${home}`);
  return (yield* hasNote(home)) || (yield* fs.exists(NodePath.join(home, mergedFile)));
});

/** Settles the note of one run, if there is one, and says when files are left. */
export const settleRun = Effect.fn("combraton.folders.settleRun")(function* (
  home: string,
  why: "write" | "remove" = "write",
) {
  const note = yield* readNote(home);
  return note === null ? null : yield* settle(home, note, why);
});

const homesIn = (runs: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readDirectory(runs)).pipe(
    Effect.map((names) => names.map((name) => NodePath.join(runs, name))),
    Effect.mapError((cause) => failed("The folders of the runs could not be read.", cause)),
  );

/** Undoes everything that was cut off when the server ended. What it cannot undo, it logs. */
export const settleAll = Effect.fn("combraton.folders.settleAll")(function* (runs: string) {
  for (const home of yield* homesIn(runs)) {
    yield* readNote(home).pipe(
      Effect.flatMap((note) =>
        note === null ? Effect.succeed(null) : settle(home, note, "start"),
      ),
      Effect.flatMap((left) => (left === null ? Effect.void : Effect.logWarning(left.sentence))),
      Effect.catch((error) => Effect.logWarning(error.message, error.cause)),
    );
  }
});

/**
 * Before files go from a run into a folder: settles what any run left there, and its own note. If
 * that was a merge of `merges` into this folder that went through, its record says all there is to say.
 */
export const settleBefore = Effect.fn("combraton.folders.settleBefore")(function* (
  run: Place,
  to: Place,
  merges: string | null = null,
) {
  const own = NodePath.dirname(run.top);
  for (const home of yield* homesIn(NodePath.dirname(own))) {
    const note = yield* readNote(home).pipe(
      Effect.catch((error) => (home === own ? error : Effect.succeed(null))),
    );
    if (home !== own && note?.top !== to.top) continue;
    const left = yield* settleRun(home);
    const isMerge = merges !== null && note?.merges === merges && note.top === to.top;
    const isRecorded = home === own && isMerge && left?.kept != null;
    if (left !== null && !isRecorded) return yield* failed(left.sentence);
  }
});

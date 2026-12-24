// Finds swaps that were cut off, by a crash or a power cut, and undoes them.
// oxlint-disable effecttsgo/node-builtin-import -- a note must be on the disk itself, not in a cache
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import { failed, type Place } from "./folderGit.ts";
import { finishSwap, SwapNote, undoSwap } from "./folderSwap.ts";

const NoteText = Schema.fromJsonString(SwapNote);
const encodeNote = Schema.encodeSync(NoteText);
const decodeNote = Schema.decodeUnknownEffect(NoteText);

/** The folders that hold the new and the old files during a swap begin like this. */
export const workPrefix = ".combraton-";

const noteOf = (home: string) => NodePath.join(home, "merge.json");

/** Writes the note of a swap beside the run's folder. A note is there completely or not at all. */
export const writeNote = async (home: string, note: SwapNote) => {
  const next = `${noteOf(home)}.new`;
  const file = await NodeFSP.open(next, "w");
  try {
    await file.writeFile(encodeNote(note));
    await file.sync();
  } finally {
    await file.close();
  }
  await NodeFSP.rename(next, noteOf(home));
};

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

/**
 * Undoes what a swap left behind, or clears up when it was done. It gives a sentence when old files
 * had to stay in the work folder, and forgets them once the person was told.
 */
const settle = Effect.fn("combraton.folders.settle")(
  function* (home: string, note: SwapNote, why: "start" | "write" | "remove") {
    const fs = yield* FileSystem.FileSystem;
    // The disk with the project may be away for now. The note must wait for it.
    if (!(yield* fs.exists(note.top))) {
      if (why === "remove") return null;
      return `Files were being written into ${note.top} when it stopped, and this folder is gone.`;
    }
    const work = () => (note.isDone ? finishSwap(note) : undoSwap(note));
    const catchAll = (cause: unknown) => failed("The old files could not be looked at.", cause);
    const left = yield* Effect.tryPromise({ try: work, catch: catchAll });
    if (left.paths.length === 0) {
      yield* fs.remove(note.work, { recursive: true, force: true }).pipe(Effect.ignore);
    }
    if (left.paths.length === 0 || (why !== "start" && !left.canRetry))
      yield* fs.remove(noteOf(home));
    if (left.paths.length === 0) return null;
    const what = note.isDone
      ? "The new files are in place, but some old ones were saved once more in that moment."
      : "Writing the files stopped halfway, and not everything could be put back.";
    const where = NodePath.join(note.work, "old");
    return `${what} These old files are in ${where}: ${left.paths.join(", ")}`;
  },
  Effect.mapError((cause) => failed("A merge that was cut off could not be undone.", cause)),
);

/** Settles the note of one run, if there is one, and fails with the sentence when files are left. */
export const settleRun = Effect.fn("combraton.folders.settleRun")(function* (
  home: string,
  why: "write" | "remove" = "write",
) {
  const note = yield* readNote(home);
  const sentence = note === null ? null : yield* settle(home, note, why);
  if (sentence !== null) return yield* failed(sentence);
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
      Effect.flatMap((sentence) => (sentence === null ? Effect.void : Effect.logWarning(sentence))),
      Effect.catch((error) => Effect.logWarning(error.message, error.cause)),
    );
  }
});

/** Before files go from a run into a folder: settles what any run left there, and its own note. */
export const settleBefore = Effect.fn("combraton.folders.settleBefore")(function* (
  run: Place,
  to: Place,
) {
  const own = NodePath.dirname(run.top);
  for (const home of yield* homesIn(NodePath.dirname(own))) {
    const note = yield* readNote(home).pipe(
      Effect.catch((error) => (home === own ? error : Effect.succeed(null))),
    );
    if (home === own || note?.top === to.top) yield* settleRun(home);
  }
});

// What changed in one file, by a whole run or in one round of one step.
import { firstChangedLine, firstLines, isInLfs } from "@combraton/drawing";
import type { CallInput, RunFileLines } from "@combraton/drawing/views";
import { type FileLines, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner } from "./errors.ts";
import { type Part, partsOf } from "./file-history.ts";
import { betweenOf, changesNow, claimsIn, placeOfRun, type RunChanges } from "./run-changes.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { whereDone } from "./where-done.ts";

type Asked = CallInput<"runFileLines">;
/** What was found of the lines, before it is known whose they are. */
type Found = Omit<FileLines, "how" | "noLines"> & Pick<RunFileLines, "how" | "noLines">;

const without = (path: string, noLines: "notChanged" | "notKnown"): Found => ({
  path,
  how: null,
  added: null,
  removed: null,
  patch: null,
  noLines,
  isCut: false,
  bytesBefore: null,
  bytesNow: null,
});

/** The lines that were kept of a removed folder. Nobody kept why there are none, or how large it was. */
const keptLines = (path: string, { kept, files }: RunChanges): Found => {
  const difference = files.find((one) => one.path === path);
  if (difference === undefined) return without(path, "notChanged");
  const found = { ...without(path, "notKnown"), ...difference };
  const patch = kept.find((one) => one.path === path)?.patch ?? null;
  if (patch === null) return found;
  if (isInLfs(patch)) return { ...found, noLines: "inLfs" };
  const start = firstLines({ text: patch, isWhole: true });
  return start === null ? { ...found, noLines: "sameText" } : { ...found, ...start, noLines: null };
};

const linesOfRun = Effect.fnUntraced(function* (path: string, changes: RunChanges) {
  const { now } = changes;
  if (now === null) return keptLines(path, changes);
  const file = { folder: now.folder, from: "start", to: now.moment, path } as const;
  const lines = yield* (yield* RunFolders).linesOf(file).pipe(Effect.catch(fromRunner));
  return lines ?? without(path, "notChanged");
});

/** The lines of one work, under the name that the file had then. */
const linesOfPart = Effect.fnUntraced(function* ({ work, path }: Part, now: RunChanges["now"]) {
  const between = betweenOf(work, now);
  if (between === null) return without(path, "notKnown");
  const lines = yield* (yield* RunFolders).linesOf({ ...between, path }).pipe(
    Effect.catch((error) =>
      // The point is gone, and with it what the file was then.
      error.why === "notFound" ? Effect.succeed(null) : fromRunner(error),
    ),
  );
  return lines ?? without(path, "notKnown");
});

/** The work in which that round of a step changed a file, and the rounds in which it did so at all. */
export const partOfStep = Effect.fnUntraced(function* (
  { path, stepId, round }: Asked,
  changes: RunChanges,
) {
  const file = changes.files.find((one) => one.path === path) ?? { path };
  const own = partsOf(yield* claimsIn(changes), file).filter(({ work }) => work.stepId === stepId);
  const part = own.findLast(({ work }) => round === null || work.round === round);
  return { part, rounds: own.map(({ work }) => work.round) };
});

const linesOfStep = Effect.fnUntraced(function* (asked: Asked, changes: RunChanges) {
  const { part, rounds } = yield* partOfStep(asked, changes);
  if (part === undefined) {
    return { ...without(asked.path, "notChanged"), round: asked.round, rounds };
  }
  return { ...(yield* linesOfPart(part, changes.now)), round: part.work.round, rounds };
});

/** What changed in the run whose folder has the files that are asked for. */
export const changesFor = Effect.fnUntraced(function* ({ runId, stepId }: Asked) {
  // A step that a second path took over was done in the folder of the first one.
  const run =
    stepId === null ? yield* (yield* Store).run(runId) : yield* whereDone({ runId, stepId });
  return yield* changesNow(run, yield* eventsOf(run));
});

/** The changed lines of one file, or why there are none to show. */
export const runFileLines = Effect.fn("runFileLines")(function* (asked: Asked) {
  const { runId, path, stepId } = asked;
  const run = yield* (yield* Store).run(runId);
  const changes = yield* changesFor(asked);
  const found =
    stepId === null
      ? { ...(yield* linesOfRun(path, changes)), round: null, rounds: [] }
      : yield* linesOfStep(asked, changes);
  const answer: RunFileLines = {
    runId,
    place: yield* placeOfRun(run),
    stepId,
    ...found,
    firstLine: found.patch === null ? null : firstChangedLine(found.patch),
  };
  return answer;
}, Effect.scoped);

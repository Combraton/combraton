// What changed in one file, by a whole run or in one round of one step.
import { firstChangedLine, firstLines } from "@combraton/drawing";
import type { CallInput, RunFileLines } from "@combraton/drawing/views";
import { type Between, type FileLines, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner } from "./errors.ts";
import {
  betweenOf,
  changesNow,
  claimsIn,
  isOf,
  placeOfRun,
  type RunChanges,
} from "./run-changes.ts";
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
  const start = firstLines({ text: patch, isWhole: true });
  return start === null ? { ...found, noLines: "sameText" } : { ...found, ...start, noLines: null };
};

/** The lines of a file between two moments, also when it had another name then. */
const linesBetween = Effect.fnUntraced(function* (
  between: Between,
  { path, movedFrom }: { readonly path: string; readonly movedFrom?: string },
) {
  const folders = yield* RunFolders;
  const lines = yield* folders.linesOf({ ...between, path });
  if (lines !== null || movedFrom === undefined) return lines ?? without(path, "notChanged");
  return (yield* folders.linesOf({ ...between, path: movedFrom })) ?? without(path, "notChanged");
});

const linesOfRun = Effect.fnUntraced(function* (path: string, changes: RunChanges) {
  const { now } = changes;
  if (now === null) return keptLines(path, changes);
  const between = { folder: now.folder, from: "start", to: now.moment } as const;
  return yield* linesBetween(between, { path }).pipe(Effect.catch(fromRunner));
});

/** What one round of a step changed in a file, and in which rounds it changed it at all. */
const linesOfStep = Effect.fnUntraced(function* (
  { path, stepId, round }: Asked,
  changes: RunChanges,
) {
  const file = changes.files.find((one) => one.path === path) ?? { path };
  const own = (yield* claimsIn(changes))
    .filter((claim) => claim.work.stepId === stepId && isOf(claim, file))
    .map(({ work }) => work);
  const rounds = own.map((work) => work.round);
  const work = own.findLast((one) => round === null || one.round === round);
  if (work === undefined) return { ...without(path, "notChanged"), round, rounds };
  const between = betweenOf(work, changes.now);
  const found =
    between === null
      ? without(path, "notKnown")
      : yield* linesBetween(between, file).pipe(
          Effect.catch((error) =>
            // The point is gone, and with it what the file was then.
            error.why === "notFound"
              ? Effect.succeed(without(path, "notKnown"))
              : fromRunner(error),
          ),
        );
  return { ...found, round: work.round, rounds };
});

/** The changed lines of one file, or why there are none to show. */
export const runFileLines = Effect.fn("runFileLines")(function* (asked: Asked) {
  const { runId, path, stepId } = asked;
  const run = yield* (yield* Store).run(runId);
  // A step that a second path took over was done in the folder of the first one.
  const done = stepId === null ? run : yield* whereDone({ runId, stepId });
  const changes = yield* changesNow(done, yield* eventsOf(done));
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
});

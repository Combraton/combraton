// The list of the files that a run changed, for a page that asks again and again while it works.
import type { RunFile, RunFiles } from "@combraton/drawing/views";
import type { FileDifference } from "@combraton/runner";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { type Claim, changesNow, claimsIn, isOf, placeOfRun } from "./run-changes.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

/** An agent writes a file in one go. This is long enough to see it in the list. */
const WRITTEN_WITHIN = 5000;
/** Nobody reads more of them, and every one goes to the page each time. */
const MOST_FILES = 2000;

/** When a file was written last, or `null` for one that is not there. */
const writtenAt = Effect.fnUntraced(function* (folder: string, { path, how }: FileDifference) {
  if (how === "removed") return null;
  const file = (yield* Path.Path).join(folder, path);
  return yield* (yield* FileSystem.FileSystem).lstat(file).pipe(
    Effect.map(({ mtime }) => Option.getOrNull(mtime)),
    Effect.orElseSucceed(() => null),
  );
});

const shown = (
  file: FileDifference,
  { claims, at, now }: { readonly claims: readonly Claim[]; readonly at: Date | null; now: number },
): RunFile => {
  const own = claims.filter((claim) => isOf(claim, file));
  const isJustWritten = at !== null && now - at.getTime() < WRITTEN_WITHIN;
  return {
    ...file,
    steps: [...new Set(own.map(({ work }) => work.stepId))],
    isBeingWritten: isJustWritten && own.some(({ work }) => work.isOpen),
    changedAt: at?.toISOString() ?? null,
  };
};

/** Those that are being written first, then the newest, and those that are gone last. */
const inOrder = (one: RunFile, other: RunFile) =>
  Number(other.isBeingWritten) - Number(one.isBeingWritten) ||
  (other.changedAt ?? "").localeCompare(one.changedAt ?? "") ||
  one.path.localeCompare(other.path);

const sumOf = (numbers: readonly (number | null)[]) =>
  numbers.reduce<number>((sum, one) => sum + (one ?? 0), 0);

/** Which files a run changed until now, by name, with the steps that did it. */
export const runFiles = Effect.fn("runFiles")(function* ({ runId }: { readonly runId: string }) {
  const run = yield* (yield* Store).run(runId);
  const changes = yield* changesNow(run, yield* eventsOf(run));
  const claims = yield* claimsIn(changes);
  const now = yield* Clock.currentTimeMillis;
  const files = yield* Effect.forEach(
    changes.files,
    Effect.fnUntraced(function* (file) {
      const at = changes.now === null ? null : yield* writtenAt(changes.now.folder, file);
      return shown(file, { claims, at, now });
    }),
    { concurrency: 8 },
  );
  const answer: RunFiles = {
    runId,
    place: yield* placeOfRun(run),
    files: files.toSorted(inOrder).slice(0, MOST_FILES),
    count: files.length,
    added: sumOf(files.map(({ added }) => added)),
    removed: sumOf(files.map(({ removed }) => removed)),
  };
  return answer;
});

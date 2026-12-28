// Brings the changes of one path into the person's own folder, and only what they saw before.
import type { MergeResult, ToMerge } from "@combraton/drawing/views";
import { RunFolders } from "@combraton/runner";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { fromRunner, notNow, runItAgain } from "./errors.ts";
import { refuseOtherMerged } from "./family.ts";
import { Following } from "./following.ts";
import { untilRead } from "./going-on.ts";
import { Live } from "./live.ts";
import type { Look } from "./look.ts";
import { mergeRisksOf } from "./merge-risks.ts";
import { projectFolderOf } from "./project-setup.ts";
import { lookAndKeep, namesIn, olderIn, receiptOf } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { endRun } from "./runs.ts";
import { refuseAtWork } from "./still-at-work.ts";
import { Store } from "./store.ts";
import { readEnd } from "./unread-end.ts";
import { runView } from "./view.ts";

/** A path that may still change its files by itself has nothing to take yet. */
export const refuseOpen = Effect.fnUntraced(function* ({ view }: RunRecord) {
  if (view?.state === "needsYou") {
    return yield* notNow("This path waits for your answer.", "Answer it, or end the run first.");
  }
  // What a paused path has done so far can be taken. That ends it.
  const isResting = !view?.steps.some(({ state }) => state === "working");
  if (view?.state === "paused" && isResting) return;
  return yield* notNow("This path is still at work.", "Wait for its end, or end the run first.");
});

/** A path that can go into the person's folder, looked at now. */
const mergeable = Effect.fnUntraced(function* (saved: RunRecord) {
  const run = yield* readEnd(saved);
  if (run.mergedAt !== null) {
    return yield* notNow("This path is in your folder already.", "Look at your files there.");
  }
  yield* refuseOtherMerged(run);
  if (run.endedAt === null) yield* refuseOpen(run);
  if (run.folder === null) {
    return yield* notNow("This path never got a folder, so it changed nothing.", runItAgain);
  }
  if (run.folderRemoved !== null) {
    return yield* notNow(
      "You removed the folder of this path, so its changes cannot go into yours any more.",
      runItAgain,
    );
  }
  yield* refuseAtWork(run);
  const looks = [lookAndKeep(run, run.folder), mergeRisksOf(run)] as const;
  const [look, risks] = yield* Effect.all(looks, { concurrency: 2 });
  return { folder: run.folder, look, risks };
});

/** A path as it can go over, and what nobody can prove about that. */
interface Mergeable {
  readonly look: Look;
  readonly risks: readonly string[];
}

/** The receipt of a path that ends here, also when it was only paused. */
const lastReceipt = (run: RunRecord, { look: { events, changes }, risks }: Mergeable) => {
  const endedAt = run.endedAt ?? events.at(-1)?.at ?? run.startedAt;
  const names = namesIn({ changes });
  const receipt = receiptOf({ ...run, endedAt }, events, names, olderIn({ changes }));
  return { ...receipt, notProved: [...receipt.notProved, ...risks] };
};

const toMergeOf = (path: Mergeable): ToMerge => {
  const { files, state } = path.look.changes;
  const { notProved } = lastReceipt(path.look.run, path);
  return { state: JSON.stringify([state, notProved]), files, notProved };
};

const setMerging = Effect.fnUntraced(function* (runId: string, merging: boolean) {
  yield* (yield* Store).changeRun(runId, (run) => ({ ...run, seen: { ...run.seen, merging } }));
});

/**
 * Takes back that a merge began, but only when the folder says that nothing went over. When it cannot
 * be asked, the mark stays, or both paths could end up in the person's folder.
 */
const unmark = Effect.fnUntraced(
  function* (runId: string, folder: string) {
    const mayBeThere = yield* (yield* RunFolders).mayBeMerged(folder).pipe(
      Effect.tapError((error) => Effect.logWarning("Nobody knows what became of a merge", error)),
      Effect.orElseSucceed(() => true),
    );
    if (!mayBeThere) yield* setMerging(runId, false);
  },
  Effect.ignore({ log: true }),
);

/** What a merge would bring into the person's folder now. They see this before they say yes. */
export const toMerge = Effect.fn("toMerge")(function* ({ runId }: { readonly runId: string }) {
  const run = yield* (yield* Store).run(runId);
  const { workId, folder, seen } = run;
  yield* untilRead(workId, runId);
  // The app was ended in a merge. When nothing went over, the person may take the other path.
  if (seen.merging && folder !== null) {
    yield* (yield* Following).oneByOne(workId, runId)(unmark(runId, folder));
    yield* (yield* Live).refresh(workId);
  }
  return toMergeOf(yield* mergeable(yield* (yield* Store).run(runId)));
});

/** Remembers the merge in the run and its receipt, which says from now on what was taken. */
const keepMerge = Effect.fnUntraced(function* (
  path: Mergeable,
  merged: NonNullable<RunRecord["seen"]["merged"]>,
) {
  const { run, events, changes } = path.look;
  const mergedAt = DateTime.formatIso(yield* DateTime.now);
  yield* (yield* Store).changeRun(run.runId, (saved) => {
    const seen = { ...saved.seen, now: changes.state, merging: false, merged };
    const changed = { ...saved, seen, mergedAt };
    const receipt = lastReceipt(changed, path);
    return { ...changed, receipt, view: runView(changed, events) };
  });
});

/**
 * Lets the files go over and remembers it. That it begins is saved before, so that after a crash
 * nobody goes on as if nothing had happened.
 */
const bringOver = Effect.fnUntraced(function* (path: Mergeable, folder: string) {
  const { look } = path;
  const { runId, plan } = look.run;
  const projectFolder = yield* projectFolderOf(plan.projectId);
  yield* setMerging(runId, true);
  const done = yield* (yield* RunFolders)
    .mergeInto({ folder, projectFolder, seen: look.changes.state })
    .pipe(
      Effect.catch(fromRunner),
      Effect.onError(() => unmark(runId, folder)),
    );
  if (!done.merged) {
    yield* unmark(runId, folder);
    return done.why === "clash"
      ? ({ result: "clash", files: done.clash } as const)
      : ({ result: "notSeen" } as const);
  }
  const { files, kept } = done;
  yield* keepMerge(path, { files, kept });
  return { result: "merged", files, kept } as const;
}, Effect.uninterruptible);

/**
 * Merges a path when it is still what the person saw. Files that both changed are never touched, and
 * then nothing is. A second click gives the answer of the first one.
 */
export const merge = Effect.fn("merge")(function* (input: {
  readonly runId: string;
  readonly seen: string;
}) {
  const store = yield* Store;
  const live = yield* Live;
  const { workId } = yield* store.run(input.runId);
  const one = Effect.gen(function* () {
    const run = yield* store.run(input.runId);
    const { merged } = run.seen;
    if (run.mergedAt !== null && merged !== null) return { result: "merged", ...merged } as const;
    const { folder, ...path } = yield* mergeable(run);
    if (toMergeOf(path).state !== input.seen) return { result: "notSeen" } as const;
    return yield* live.whileMerging(run)(bringOver(path, folder));
  });
  const result: MergeResult = yield* (yield* Following).oneByOne(workId, input.runId)(one);
  // A path that was paused must not go on behind what the person took. If this fails, a second click
  // tries it again, and until then `continueRun` refuses.
  if (result.result === "merged") {
    yield* endRun(input).pipe(
      Effect.catch((error) => Effect.logWarning("A merged path did not end", { error })),
    );
  }
  return result;
});

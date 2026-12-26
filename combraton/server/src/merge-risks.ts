// What nobody can prove about a merge, because it is about the person's own files and not the work.
import { type MergeRisks, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { projectFolderOf } from "./project-setup.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

const MOST_FILES = 5;

/** What an agent did in a submodule stays in the folder of its run, so the person must hear of it. */
export const inSubmodules = (
  names: readonly string[],
  what = "That does not come into your folder, so what worked here may not work there.",
) => {
  if (names.length === 0) return [];
  const more = names.length > MOST_FILES ? ` and ${names.length - MOST_FILES} more` : "";
  const which = `${names.slice(0, MOST_FILES).join(", ")}${more}`;
  const where = names.length === 1 ? "the submodule" : "these submodules:";
  return [`This work changed something in ${where} ${which}. ${what}`];
};

/** The warnings as sentences, with at most five files. A warning too many is better than one too few. */
export const sentencesOf = ({
  linesLost,
  filesLost,
  hasMovedOn,
  submodulesChanged = [],
}: MergeRisks) => {
  const files = [
    ...filesLost.map((file) => `This takes away the file ${file} that you had never committed.`),
    ...linesLost.map((file) => `This takes away lines in ${file} that you had not committed.`),
  ];
  const more = files.length - MOST_FILES;
  return [
    ...files.slice(0, MOST_FILES),
    ...(more > 0 ? [`And ${more} more ${more === 1 ? "file" : "files"}.`] : []),
    ...inSubmodules(submodulesChanged),
    ...(hasMovedOn
      ? ["Your folder has changed since this work started, and no command ran on both together."]
      : []),
  ];
};

/**
 * What to add to "Not proved" as long as a run is not merged. The person's folder changes at any time,
 * so this is asked anew each time. When nobody can tell, it says that too.
 */
export const mergeRisksOf = Effect.fn("mergeRisksOf")(function* (run: RunRecord) {
  const { folder, folderRemoved, mergedAt, plan } = run;
  if (folder === null || mergedAt !== null) return [];
  if (folderRemoved !== null) {
    // Nothing of it can be merged any more. What it did in a submodule is still part of its account.
    const kept = yield* (yield* Store).keptChanges(run.runId);
    return inSubmodules(kept?.submodulesChanged ?? []);
  }
  const folders = yield* RunFolders;
  return yield* projectFolderOf(plan.projectId).pipe(
    Effect.flatMap((projectFolder) => folders.mergeRisks({ folder, projectFolder })),
    Effect.timeout("5 seconds"),
    Effect.map(sentencesOf),
    // Without its folder it cannot be merged at all, and the merge says so.
    Effect.catchIf(
      (error) => error._tag === "RunnerError" && error.why === "folderMissing",
      () => Effect.succeed([]),
    ),
    Effect.catch((error) =>
      Effect.logWarning("Nobody knows what a merge would take away", {
        runId: run.runId,
        error,
      }).pipe(Effect.as(["Nobody could check whether your own uncommitted lines stay."])),
    ),
  );
});

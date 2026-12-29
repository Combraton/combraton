// The files that one round of a step changed, each with the lines that are its own.
import type { FileChange } from "@combraton/drawing/views";
import { type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fileWorks, type FileWork } from "./file-works.ts";
import { changesOf } from "./look.ts";
import { folderNow, type RunRecord } from "./records.ts";
import { RunLooks } from "./run-looks.ts";

/** Files of which nobody can say more than that they were changed. */
export const namesOnly = (names: readonly string[]): readonly FileChange[] =>
  names.map((path) => ({ path, how: "changed", patch: null }));

/** Each of these names with its lines, where they were found. */
const pick = (names: readonly string[], all: readonly FileChange[]) =>
  namesOnly(names).map((name) => all.find(({ path }) => path === name.path) ?? name);

/**
 * The lines of the whole run, for a run from before the files were kept at each step. They are those of
 * this step only where no other one changed the same file. A lost folder still leaves the names.
 */
const fromWholeRun = Effect.fnUntraced(function* (
  run: RunRecord,
  names: readonly string[],
  others: readonly FileWork[],
) {
  if (run.folder === null) return [];
  const all = yield* changesOf(run, run.folder).pipe(
    Effect.map(({ files }) => files),
    // The reason is in the log already.
    Effect.orElseSucceed((): readonly FileChange[] => []),
  );
  const isShared = (path: string) =>
    others.some((work) => work.names === null || work.names.includes(path));
  return pick(names, all).map((file) => (isShared(file.path) ? { ...file, patch: null } : file));
});

/** What a round of an agent changed until now, or until its end. */
export const filesOfRound = Effect.fn("filesOfRound")(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
  { stepId, round }: { readonly stepId: string; readonly round: number },
) {
  const { works } = fileWorks(run, events);
  const work = works.find((one) => one.stepId === stepId && one.round === round);
  const isAgent = run.plan.workflow.steps.some(({ id, kind }) => id === stepId && kind === "agent");
  if (work === undefined || !isAgent || work.names?.length === 0) return [];
  const { from, to, names } = work;
  const folder = folderNow(run);
  const whole = fromWholeRun(
    run,
    names ?? [],
    works.filter((one) => one.stepId !== stepId && !one.isUndone),
  );
  if (folder === null || from === null) return yield* whole;
  const looks = yield* RunLooks;
  const folders = yield* RunFolders;
  return yield* Effect.gen(function* () {
    // The folder is not read once more: a look gives the files of now a name.
    const end = to === "now" ? yield* looks.look({ ...run, folder }, events) : to;
    const own = yield* folders.patchesBetween({ folder, from, to: end });
    return names === null ? own : pick(names, own);
  }).pipe(
    Effect.scoped,
    // The files of then cannot be read any more. That is no reason to hide the rest of the step.
    Effect.catch((error) =>
      Effect.logWarning("The changes of a step could not be read", { stepId, error }).pipe(
        Effect.andThen(whole),
      ),
    ),
  );
});

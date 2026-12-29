// Tells the pages that files of a run may have changed, so that they ask which. Nobody watches the
// folder: an agent that does something and a command that works are the signs. Nothing is saved.
import type { RunView, WorkView } from "@combraton/drawing/views";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";

/** The time between two signs of one run, and between two looks at its folder. */
export const BETWEEN_LOOKS = 3000;

/** A command has no chat, so nobody hears what it does. */
const hasCommandAtWork = (run: RunView) =>
  run.endedAt === null &&
  run.steps.some(
    ({ stepId, state }) =>
      state === "working" &&
      run.workflow.steps.some(({ id, kind }) => id === stepId && kind === "check"),
  );

/** Another text whenever a step began, ended or waits. */
const standOf = ({ endedAt, steps }: RunView) =>
  JSON.stringify([endedAt, steps.map(({ state, round }) => [state, round])]);

/** Gives the signs of each run, one at once and the others with time in between. */
const makeSigns = Effect.fnUntraced(function* (
  tell: Effect.Effect<unknown>,
  isAtWork: (runId: string) => boolean,
) {
  const giving = yield* FiberMap.make<string>();
  const last = new Map<string, number>();
  /** The runs in which something happened since their last sign. */
  const wanted = new Set<string>();

  const give = Effect.fnUntraced(function* (runId: string) {
    do {
      const now = yield* Clock.currentTimeMillis;
      const before = last.get(runId);
      yield* Effect.sleep(before === undefined ? 0 : Math.max(0, before + BETWEEN_LOOKS - now));
      // One that waited is also the sign for all that happened until now.
      wanted.delete(runId);
      // The time as the number: it is also greater than those from before a restart of the app.
      last.set(runId, Math.max(yield* Clock.currentTimeMillis, (before ?? -1) + 1));
      yield* tell;
    } while (wanted.has(runId) || isAtWork(runId));
  });
  const soon = (runId: string) => {
    wanted.add(runId);
    return FiberMap.run(giving, runId, give(runId), { onlyIfMissing: true });
  };
  return { last, soon };
});

/** Gives signs for as long as its scope is open. `tell` has the pages look again. */
export const makeFileNews = Effect.fnUntraced(function* (tell: Effect.Effect<unknown>) {
  const stands = new Map<string, string>();
  const agentsAtWork = new Set<string>();
  const commandsAtWork = new Set<string>();
  const { last, soon } = yield* makeSigns(
    tell,
    (runId) => agentsAtWork.has(runId) || commandsAtWork.has(runId),
  );
  const mark = (runs: Set<string>, runId: string, isAtWork: boolean) => {
    if (isAtWork) runs.add(runId);
    else runs.delete(runId);
  };

  return {
    /** Call it when an agent of a run begins or finishes to do something. */
    agentActs: (runId: string, isAtIt: boolean) => {
      mark(agentsAtWork, runId, isAtIt);
      return soon(runId);
    },
    /** Call it whenever a work was read again. */
    follow: Effect.fnUntraced(function* ({ runs }: WorkView) {
      for (const run of runs) {
        const { runId } = run;
        const [before, now] = [stands.get(runId), standOf(run)];
        stands.set(runId, now);
        mark(commandsAtWork, runId, hasCommandAtWork(run));
        if (run.endedAt !== null) agentsAtWork.delete(runId);
        // A run that was over before the app began has no news.
        const isOld = before === undefined && run.endedAt !== null;
        if (before !== now && !isOld) yield* soon(runId);
      }
    }),
    /** When the last sign of a run was given, or `null` when there was none yet. */
    lastOf: (runId: string) => last.get(runId) ?? null,
    /** The work with the last sign of each run. */
    over: (work: WorkView): WorkView => {
      if (!work.runs.some(({ runId }) => last.has(runId))) return work;
      const runs = work.runs.map((run) => {
        const filesNews = last.get(run.runId);
        return filesNews === undefined ? run : { ...run, filesNews };
      });
      return { ...work, runs };
    },
  };
});

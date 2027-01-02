// What the commands of checks print while they work. It is only in memory: how a command ended, with
// its output, is saved in the events, and after a restart its command begins anew.
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { placeOf } from "./at-work.ts";

interface StepOfRun {
  readonly runId: string;
  readonly stepId: string;
}

/** The end of what a command has printed until now, as it came, and when it printed last. */
export interface Printed {
  readonly text: string;
  /** Whether more came before `text`. It can begin in the middle of a word then. */
  readonly isCut: boolean;
  readonly at: string;
}

/** A check whose command works now. It is the same object until the command has ended. */
export interface CheckAtWork {
  readonly round: number;
  readonly startedAt: string;
  /** `null` until the command prints something. */
  readonly printed: Printed | null;
}

/** So many letters are kept at least. It is twice what a page gets, so that a key is seen whole. */
const KEPT = 128 * 1024;

const nowAsText = Effect.map(DateTime.now, DateTime.formatIso);

/** Adds a piece. It cuts only now and then, because to copy the text for each line would take long. */
function withMore(before: Printed | null, piece: string, at: string): Printed {
  const text = (before?.text ?? "") + piece;
  if (text.length <= 2 * KEPT) return { text, isCut: before?.isCut ?? false, at };
  return { text: text.slice(-KEPT), isCut: true, at };
}

/** The checks at work in all runs. The runner writes here, and whoever shows a check reads. */
export class ChecksAtWork extends Context.Service<
  ChecksAtWork,
  {
    /**
     * Keeps what this work prints until it has ended. `print` waits for nobody who reads, so a
     * command is never slower because somebody looks.
     */
    readonly during: <A, E, R>(
      about: StepOfRun & { readonly round: number },
      work: (print: (piece: string) => Effect.Effect<void>) => Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>;
    /** `null` when no command works in this step now. */
    readonly find: (step: StepOfRun) => CheckAtWork | null;
  }
>()("@combraton/runner/checks-at-work/ChecksAtWork") {}

/** Knows of no check yet. */
export const layerChecksAtWork = Layer.sync(ChecksAtWork, () => {
  const all = new Map<string, CheckAtWork>();
  return ChecksAtWork.of({
    find: ({ runId, stepId }) => all.get(placeOf(runId, stepId)) ?? null,
    during: Effect.fnUntraced(function* ({ runId, stepId, round }, work) {
      const place = placeOf(runId, stepId);
      const check = { round, startedAt: yield* nowAsText, printed: null as Printed | null };
      all.set(place, check);
      const print = Effect.fnUntraced(function* (piece: string) {
        // The first half of a letter alone is no text yet.
        if (piece !== "") check.printed = withMore(check.printed, piece, yield* nowAsText);
      });
      return yield* work(print).pipe(Effect.ensuring(Effect.sync(() => all.delete(place))));
    }),
  });
});

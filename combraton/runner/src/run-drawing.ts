import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** What a run does after one move. "wait" is over when the person decided something. */
export const Next = Schema.Literals(["again", "wait", "over"]);
export type Next = typeof Next.Type;

/** The two things that must survive a restart of the app. The names are unique in a run. */
export interface Lasting<E, R> {
  /** Makes one move. It is not made again once it ended, and made again when it was cut off. */
  readonly move: (name: string) => Effect.Effect<Next, E, R>;
  /** Sleeps until the run is woken. Waking it once too often does no harm. */
  readonly sleep: (name: string) => Effect.Effect<void, E, R>;
}

/**
 * Runs a drawing to its end. It only goes round: what a move is, is read from the saved events each
 * time. So this never changes with the rules, and an open run can go on after an update of the app.
 */
export const runDrawing = Effect.fnUntraced(function* <E, R>(lasting: Lasting<E, R>) {
  for (let number = 1; ; number += 1) {
    const next = yield* lasting.move(`move ${number}`);
    if (next === "over") return;
    if (next === "wait") yield* lasting.sleep(`person ${number}`);
  }
});

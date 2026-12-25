import type * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";

/** Lets the work on one thing wait for the work on the same thing before it. */
export type OneByOne = (
  name: string,
) => <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;

/** Makes a row of its own for each name. Work on other things never waits in it. */
export const oneByOne = (): OneByOne => {
  const locks = new Map<string, Semaphore.Semaphore>();
  return (name) => {
    const lock = locks.get(name) ?? Semaphore.makeUnsafe(1);
    locks.set(name, lock);
    return lock.withPermit;
  };
};

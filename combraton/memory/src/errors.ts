import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";
import type { SqlError } from "effect/sql/SqlError";

import { MemoryError } from "./memory.ts";

/** The time that is written beside everything that is kept. */
export const now = Effect.map(DateTime.now, DateTime.formatIso);

/** The error for something that was asked for and is not there. */
export const notFound = (message: string) => new MemoryError({ reason: "notFound", message });

/** The error for an id that no memory in use has. */
export const noteNotFound = () => notFound("This note is not in the memory.");

/** Turns a fault underneath into one plain sentence for the person. */
export const saying =
  (message: string) =>
  <A, R>(
    effect: Effect.Effect<A, MemoryError | SqlError | Schema.SchemaError, R>,
  ): Effect.Effect<A, MemoryError, R> =>
    Effect.mapError(effect, (error) =>
      error._tag === "MemoryError"
        ? error
        : new MemoryError({ reason: "failed", message, cause: error }),
    );

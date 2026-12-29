// What one call between page and server looks like.
import * as Schema from "effect/Schema";

/** What every call in the list looks like. `scope` is the right a client needs to use it. */
export interface Call {
  readonly scope: "read" | "operate";
  /** Whether it goes on answering until the page stops it. */
  readonly stream: boolean;
  readonly input: Schema.Struct<Schema.Struct.Fields>;
  readonly answer: Schema.Codec<unknown, unknown>;
}

/** Many answers, each when something changes. */
export const watch = <Fields extends Schema.Struct.Fields, Answer>(
  fields: Fields,
  answer: Answer,
) => ({ scope: "read", stream: true, input: Schema.Struct(fields), answer }) as const;

/** One answer, and nothing changes. */
export const read = <Fields extends Schema.Struct.Fields, Answer>(fields: Fields, answer: Answer) =>
  ({ scope: "read", stream: false, input: Schema.Struct(fields), answer }) as const;

/** One answer, and something is changed or started. */
export const operate = <Fields extends Schema.Struct.Fields, Answer>(
  fields: Fields,
  answer: Answer,
) => ({ scope: "operate", stream: false, input: Schema.Struct(fields), answer }) as const;

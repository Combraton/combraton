import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { noteNotFound } from "./errors.ts";
import { MemoryError, type Pack, ProjectMemory } from "./memory.ts";

const notBuiltYet = () =>
  Effect.fail(new MemoryError({ reason: "notBuiltYet", message: "Memory is not built yet." }));

/** Stands in until memory is built: every call says that it is not. */
export const layerNotBuiltYet = Layer.succeed(ProjectMemory, {
  save: notBuiltYet,
  ask: notBuiltYet,
  check: notBuiltYet,
  show: notBuiltYet,
  list: notBuiltYet,
  find: notBuiltYet,
  confirm: notBuiltYet,
  drop: notBuiltYet,
  change: notBuiltYet,
  recordUse: notBuiltYet,
  isOn: notBuiltYet,
  turn: notBuiltYet,
});

const emptyPack: Pack = { items: [], notSearched: [], confirmed: "", others: "", text: "" };
const findsNothing = () => Effect.succeed([]);
const knowsNone = () => Effect.succeed(new Map());
const givesNothing = () => Effect.succeed(emptyPack);
const hasNoNote = () => Effect.fail(noteNotFound());
const isAlwaysOn = () => Effect.succeed(true);
const doesNothing = () => Effect.void;

/** A memory that keeps nothing and finds nothing, for tests of code that needs one. */
export const layerEmpty = Layer.succeed(ProjectMemory, {
  save: findsNothing,
  ask: givesNothing,
  check: findsNothing,
  show: givesNothing,
  list: findsNothing,
  find: knowsNone,
  confirm: doesNothing,
  drop: doesNothing,
  change: hasNoNote,
  recordUse: doesNothing,
  isOn: isAlwaysOn,
  turn: doesNothing,
});

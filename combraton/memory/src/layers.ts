import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { noteNotFound } from "./errors.ts";
import { type Pack, ProjectMemory } from "./memory.ts";

const emptyPack: Pack = { items: [], notSearched: [], confirmed: "", others: "", text: "" };
const findsNothing = () => Effect.succeed([]);
const knowsNone = () => Effect.succeed(new Map());
const givesNothing = () => Effect.succeed(emptyPack);
const hasNoNote = () => Effect.fail(noteNotFound());
const hasNone = () => Effect.succeed(false);
const isAlwaysOn = () => Effect.succeed(true);
const doesNothing = () => Effect.void;

/** A memory that keeps nothing and finds nothing, for tests of code that needs one. */
export const layerEmpty = Layer.succeed(ProjectMemory, {
  save: findsNothing,
  ask: givesNothing,
  check: findsNothing,
  show: givesNothing,
  list: findsNothing,
  hasNotes: hasNone,
  find: knowsNone,
  confirm: doesNothing,
  drop: doesNothing,
  change: hasNoNote,
  recordUse: doesNothing,
  isOn: isAlwaysOn,
  turn: doesNothing,
});

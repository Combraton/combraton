// Keeps the places of moved cards on this computer, for each piece of work. They are in no drawing's file.
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { nowhere, type Place, type Places } from "./moved.ts";

const key = "combraton.moved-cards";
// So many pieces of work are remembered. The one that was changed longest ago goes first.
const most = 200;

const Stored = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      workId: Schema.String,
      cards: Schema.Record(
        Schema.String,
        Schema.Struct({
          x: Schema.Finite,
          y: Schema.Finite,
          free: Schema.optional(Schema.Literal(true)),
        }),
      ),
    }),
  ),
);
type Stored = typeof Stored.Type;
const read = Schema.decodeOption(Stored);

// A browser can forbid its storage, and what is in it can be damaged. The cards then stand in rows.
function readAll(): Stored {
  try {
    const text = localStorage.getItem(key);
    return text === null ? [] : Option.getOrElse(read(text), () => []);
  } catch {
    return [];
  }
}

const placeOf = ({ x, y, free }: { x: number; y: number; free?: true | undefined }): Place =>
  free ? { x, y, free } : { x, y };

const isSame = (one: Place | undefined, other: Place | undefined) =>
  one?.x === other?.x && one?.y === other?.y && one?.free === other?.free;

/** Where the person put the cards of a piece of work on this computer. */
export function readPlaces(workId: string): Places {
  const found = readAll().find((one) => one.workId === workId);
  if (!found) return nowhere;
  return new Map(Object.entries(found.cards).map(([id, place]) => [id, placeOf(place)]));
}

/**
 * Keeps what changed between two states of this window. A card that another window moved meanwhile
 * stays as it is there.
 */
export function keepPlaces(
  workId: string,
  { before, after }: { readonly before: Places; readonly after: Places },
): void {
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (id) => !isSame(before.get(id), after.get(id)),
  );
  if (changed.length === 0) return;
  const all = readAll();
  const now = new Map(Object.entries(all.find((one) => one.workId === workId)?.cards ?? {}));
  for (const id of changed) {
    const place = after.get(id);
    if (place) now.set(id, place);
    else now.delete(id);
  }
  const cards = Object.fromEntries(now);
  const others = all.filter((one) => one.workId !== workId);
  const next = Object.keys(cards).length > 0 ? [...others, { workId, cards }] : others;
  try {
    localStorage.setItem(key, JSON.stringify(next.slice(-most)));
  } catch {
    // Full or forbidden: the cards stay where they are until the page is left.
  }
}

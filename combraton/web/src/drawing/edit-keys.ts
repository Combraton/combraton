// The keys that change a drawing, while a card or something else of the drawing has the keyboard.
import type { Added } from "../edit/canvas-edits.ts";
import type { Point } from "./geometry.ts";

/** What a key asks for: add a step, begin an arrow, remove the step, or move the card so far. */
export type Asked = Added | "connect" | "remove" | Point;

const letters: Readonly<Record<string, Asked>> = {
  a: "agent",
  l: "review",
  k: "check",
  c: "connect",
  delete: "remove",
  backspace: "remove",
};

// One step of a card that is moved with the keys: from dot to dot of the ground.
const step = 24;
const moves: Readonly<Record<string, Point>> = {
  ArrowUp: { x: 0, y: -step },
  ArrowDown: { x: 0, y: step },
  ArrowLeft: { x: -step, y: 0 },
  ArrowRight: { x: step, y: 0 },
};

/** What a key press asks for, or `null` for any other key and for shortcuts of the browser. */
export function editKey({
  key,
  metaKey,
  ctrlKey,
  altKey,
  repeat,
}: {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly repeat: boolean;
}): Asked | null {
  if (metaKey || ctrlKey) return null;
  if (altKey) return moves[key] ?? null;
  // A key that is held down adds or removes one step, not twenty.
  return repeat ? null : (letters[key.toLowerCase()] ?? null);
}

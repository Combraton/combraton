// The keys that move a card: Alt and an arrow, while the card has the keyboard.
import type { Point } from "./geometry.ts";
import { keyStep } from "./moved-words.ts";

const moves: ReadonlyMap<string, Point> = new Map([
  ["ArrowUp", { x: 0, y: -keyStep }],
  ["ArrowDown", { x: 0, y: keyStep }],
  ["ArrowLeft", { x: -keyStep, y: 0 }],
  ["ArrowRight", { x: keyStep, y: 0 }],
]);

/** How far a key press moves the card, or `null` for any other key. */
export function moveKey({
  key,
  metaKey,
  ctrlKey,
  altKey,
}: {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
}): Point | null {
  return altKey && !metaKey && !ctrlKey ? (moves.get(key) ?? null) : null;
}

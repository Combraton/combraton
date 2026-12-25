// What a screen reader hears of a card that was moved with the keys.
import type { Point } from "./geometry.ts";
import type { Place } from "./moved.ts";

/** One step of a card that is moved with the keys: from dot to dot of the ground. */
export const keyStep = 24;

const directionOf = ({ x, y }: Point) =>
  x === 0 ? (y < 0 ? "up" : "down") : x < 0 ? "left" : "right";

function farOf(by: number, back: string, on: string): readonly string[] {
  const steps = Math.round(Math.abs(by) / keyStep);
  return steps === 0 ? [] : [`${steps} ${steps === 1 ? "step" : "steps"} ${by < 0 ? back : on}`];
}

/** Which way the card went and where it stands now, so that each move is a sentence of its own. */
export function movedWords(name: string, by: Point, place: Place): string {
  const far = [...farOf(place.x, "left", "right"), ...farOf(place.y, "up", "down")];
  const from = place.free ? "the middle of the first row" : "its place in the rows";
  const where = far.length === 0 ? `at ${from}` : `${far.join(" and ")} from ${from}`;
  return `${name} moved ${directionOf(by)}. It is ${where}.`;
}

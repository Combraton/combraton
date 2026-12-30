import { useLost } from "../parts/lost.ts";
import { stillAhead } from "./schedule-words.ts";

/**
 * The next time that the page of a work may name, or `null`. Without a connection nobody here knows
 * whether the schedule still stands, and a time that is over is no next one.
 */
export function useNextAt(at: string | null, now: number): string | null {
  const isLost = useLost() !== null;
  return isLost ? null : stillAhead(at, now);
}

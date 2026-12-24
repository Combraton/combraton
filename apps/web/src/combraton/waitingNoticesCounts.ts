// How much work is under way and how much waits for the person, as the desktop app wants to know
// it: for the number on its Dock icon, and for its question before it quits.
import { waitingForYou } from "@combraton/web";

import type { PlacedRow } from "./sidebarRows";

/** `atWork` runs go on by themselves or wait for an answer. `waiting` is what asks the person. */
export interface WorkCounts {
  readonly atWork: number;
  readonly waiting: number;
}

/** What the desktop app offers the page for this. A browser has nothing of the sort. */
export interface DesktopCounts {
  readonly setWorkCounts: (counts: WorkCounts) => Promise<void>;
}

declare global {
  interface Window {
    readonly combratonDesktop?: DesktopCounts;
  }
}

function workCounts(placed: readonly PlacedRow[]): WorkCounts {
  const rows = placed.map(({ row }) => row);
  return {
    atWork: rows.filter(
      ({ state, archived }) => !archived && (state === "running" || state === "needsYou"),
    ).length,
    waiting: waitingForYou(rows)?.count ?? 0,
  };
}

/** Tells the app the counts of all work, each time one of them changes. */
export function countReporter(
  app: DesktopCounts | undefined,
): (placed: readonly PlacedRow[]) => void {
  let told = "";
  return (placed) => {
    if (app === undefined) return;
    const counts = workCounts(placed);
    const next = `${counts.atWork}:${counts.waiting}`;
    if (next === told) return;
    told = next;
    void app.setWorkCounts(counts).catch(() => undefined);
  };
}

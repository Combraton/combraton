// How much work is under way and how much waits for the person, as the desktop app wants to know
// it: for the number on its Dock icon, and for its question before it quits. For that question it
// is also told where something is unsaved.
import type { EnvironmentId } from "@combraton-base/contracts";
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
  readonly setUnsaved: (places: readonly string[]) => Promise<void>;
}

declare global {
  interface Window {
    readonly combratonDesktop?: DesktopCounts;
  }
}

/** The server on this computer, and the servers that have a connection now. */
export interface Servers {
  readonly own: EnvironmentId | null;
  readonly connected: ReadonlySet<EnvironmentId>;
}

/**
 * The counts over all work. Work at work counts on this computer only, as a quit of the app touches
 * no other. What waits counts where it can be answered: a lost server keeps its last rows.
 */
export function workCounts(placed: readonly PlacedRow[], { own, connected }: Servers): WorkCounts {
  const here = placed.filter(({ environmentId }) => environmentId === own);
  const reached = placed.filter(({ environmentId }) => connected.has(environmentId));
  return {
    atWork: here.filter(
      ({ row: { state, archived } }) => !archived && (state === "running" || state === "needsYou"),
    ).length,
    waiting: waitingForYou(reached.map(({ row }) => row))?.count ?? 0,
  };
}

/** Tells the app the counts, each time one of them changes. */
export function countReporter(app: DesktopCounts | undefined): (counts: WorkCounts) => void {
  let told = "";
  return (counts) => {
    if (app === undefined) return;
    const next = `${counts.atWork}:${counts.waiting}`;
    if (next === told) return;
    told = next;
    void app.setWorkCounts(counts).catch(() => undefined);
  };
}

// The app refuses a name with several lines or hidden signs, and one that is too long.
const hidden = /[\p{Cc}\p{Zl}\p{Zp}\u200e\u200f\u202a-\u202e\u2066-\u2069\s]+/gu;

function oneLine(place: string): string {
  const signs = [...place.replace(hidden, " ").trim()];
  return signs.length <= 100 ? signs.join("") : `${signs.slice(0, 99).join("")}…`;
}

/** Tells the app where something of the person's is not saved. */
export const unsavedReporter = (app: DesktopCounts | undefined) => (places: readonly string[]) =>
  void app?.setUnsaved(places.slice(0, 50).map(oneLine)).catch(() => undefined);

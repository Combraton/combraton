// Fetches what the commands of a chat printed. The server leaves it out of a chat, and the search
// has to look through it.
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { turnItemDetailRevision } from "@combraton-base/client-runtime/work-log/item-detail";

import { heldOutputs, type Outputs, plainOutput } from "./chatSearch";

type Line = OrchestrationV2ProjectedTurnItem;

/** What was read so far, how many commands are still to be read, and how many could not be. */
export interface OutputsRead {
  readonly outputs: Outputs;
  readonly waiting: number;
  readonly missed: number;
}

/** Where the reading starts: no output is known, and none is on its way. */
export const nothingRead: OutputsRead = { outputs: new Map(), waiting: 0, missed: 0 };

// So many at once that a long chat is read soon, and the server has room for everything else.
const atOnce = 8;

const nameOf = ({ item, sourceItemId }: Line) => `${sourceItemId} ${turnItemDetailRevision(item)}`;

/**
 * Reads each output once with `read`, which gives `null` for one that it could not get. `ask` can
 * be called with the same lines again and again. `stop` ends it.
 */
export function createOutputReader(read: (line: Line) => Promise<string | null>) {
  const asked = new Set<string>();
  const queue: Line[] = [];
  const listeners = new Set<() => void>();
  let now = nothingRead;
  let reading = false;
  let stopped = false;

  const tell = (next: OutputsRead) => {
    now = next;
    for (const listener of listeners) listener();
  };
  const readAll = async () => {
    reading = true;
    while (queue.length > 0 && !stopped) {
      const lines = queue.splice(0, atOnce);
      const texts = await Promise.all(lines.map((line) => read(line).catch(() => null)));
      const outputs = new Map(now.outputs);
      for (const [index, line] of lines.entries()) {
        const text = texts[index];
        if (typeof text === "string") outputs.set(line.sourceItemId, plainOutput(text));
      }
      const missed = now.missed + texts.filter((text) => text === null).length;
      tell({ outputs, waiting: queue.length, missed });
    }
    reading = false;
  };
  return {
    now: () => now,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ask: (lines: readonly Line[]) => {
      stopped = false;
      // A command that still runs is read when it has ended.
      const fresh = heldOutputs(lines).filter(
        (line) => turnItemDetailRevision(line.item) !== "live" && !asked.has(nameOf(line)),
      );
      for (const line of fresh) asked.add(nameOf(line));
      queue.push(...fresh);
      if (fresh.length > 0) tell({ ...now, waiting: queue.length });
      if (!reading && queue.length > 0) void readAll();
    },
    stop: () => {
      stopped = true;
    },
  };
}

// Fetches the lines of a chat of which the server holds a part back, such as what a command printed.
// The search has to look through them.
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";

import { canBeRead, nameOf, type ReadLines, searchedIn } from "./chatSearch";

type Line = OrchestrationV2ProjectedTurnItem;

/** What was read so far, and which lines could not be read. */
export interface LinesRead {
  readonly read: ReadLines;
  readonly failed: ReadonlySet<string>;
}

// So many at once that a long chat is read soon, and the server has room for everything else.
const atOnce = 8;

// What is known after the server has answered for `lines`. No answer is `null`.
function withAnswers(
  now: LinesRead,
  lines: readonly Line[],
  items: readonly (OrchestrationV2TurnItem | null)[],
): LinesRead {
  const [read, failed] = [new Map(now.read), new Set(now.failed)];
  for (const [index, line] of lines.entries()) {
    const item = items[index];
    if (item) read.set(nameOf(line), searchedIn(item));
    else failed.add(nameOf(line));
  }
  return { read, failed };
}

/**
 * Reads each line once with `read`, which gives `null` for one that it could not get. `ask` can be
 * called with the same lines again and again. A new `search` tries again what could not be read.
 * `stop` ends the reading.
 */
export function createLineReader(read: (line: Line) => Promise<OrchestrationV2TurnItem | null>) {
  const asked = new Set<string>();
  const queue: Line[] = [];
  const listeners = new Set<() => void>();
  let now: LinesRead = { read: new Map(), failed: new Set() };
  let last = "";
  let reading = false;
  let stopped = false;

  const tell = (next: LinesRead) => {
    now = next;
    for (const listener of listeners) listener();
  };
  const readAll = async () => {
    reading = true;
    while (queue.length > 0 && !stopped) {
      const lines = queue.splice(0, atOnce);
      const items = await Promise.all(lines.map((line) => read(line).catch(() => null)));
      tell(withAnswers(now, lines, items));
    }
    reading = false;
  };
  const forgetFailed = () => {
    if (now.failed.size === 0) return;
    for (const name of now.failed) asked.delete(name);
    tell({ ...now, failed: new Set() });
  };
  return {
    now: () => now,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ask: (lines: readonly Line[], search: string) => {
      stopped = false;
      if (search !== last) forgetFailed();
      last = search;
      const fresh = lines.filter((line) => canBeRead(line) && !asked.has(nameOf(line)));
      for (const line of fresh) asked.add(nameOf(line));
      queue.push(...fresh);
      if (!reading && queue.length > 0) void readAll();
    },
    stop: () => {
      stopped = true;
    },
  };
}

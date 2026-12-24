// Which system messages about workflows are up. It says what is shown and what is taken back, and
// knows nothing of the browser.
import { type About, noticeFor, type Seen, seenOf, stillHolds } from "@combraton/web";

import type { PlacedRow } from "./sidebarRows";

/** What a message says. */
export interface Words {
  readonly title: string;
  readonly body: string;
  /** Never used twice: Windows closes a message at once when its tag was used before. */
  readonly tag: string;
}

/** Shows a message, or gives `null` when none is shown now. */
export type Tell = (placed: PlacedRow, words: Words) => { close(): void } | null;

/** Looks at one row of work, each time it may have changed: never two messages for one. */
export function noticeBoard(tell: Tell): (placed: PlacedRow) => void {
  const seen = new Map<string, Seen>();
  const open = new Map<string, { readonly message: { close(): void }; readonly about: About }>();
  let shown = 0;
  const close = (key: string) => {
    open.get(key)?.message.close();
    open.delete(key);
  };
  return (placed) => {
    const key = `${placed.environmentId}:${placed.row.workId}`;
    const held = open.get(key);
    if (held && !stillHolds(held.about, placed.row)) close(key);
    const news = noticeFor(seen.get(key), placed.row);
    seen.set(key, seenOf(placed.row));
    if (news === null) return;
    close(key);
    shown += 1;
    const { about, title, body } = news;
    const message = tell(placed, { title, body, tag: `${key}:${shown}` });
    if (message) open.set(key, { message, about });
  };
}

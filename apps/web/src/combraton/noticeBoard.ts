// Which system messages about workflows are up. It says what is shown and what is taken back, and
// knows nothing of the browser.
import { type About, noticeFor, type Seen, seenOf, stillHolds } from "@combraton/web";

import type { PlacedRow } from "./sidebarRows";

/** What a message says. */
export interface Words {
  readonly about: About;
  readonly title: string;
  readonly body: string;
  /** Never used twice: Windows closes a message at once when its tag was used before. */
  readonly tag: string;
}

/** Where the person is, as the address of the open page says it. */
export interface Where {
  readonly inFront: boolean;
  readonly page: {
    readonly environmentId?: string;
    readonly workId?: string;
    readonly threadId?: string;
  };
}

/**
 * How a message reaches the person: as the system's while they look elsewhere, as the app's small
 * one on a page that does not show it, or not at all.
 */
export function reachOf(
  about: About,
  { environmentId, row }: PlacedRow,
  { inFront, page }: Where,
): "system" | "app" | null {
  if (!inFront) return "system";
  // The chat of a step shows what its agent asks, and nothing of the other steps or of the end.
  const asksHere =
    about === "asks" &&
    row.chats.some(({ chatId, state }) => chatId === page.threadId && state === "needsYou");
  const isHere = page.environmentId === environmentId && (page.workId === row.workId || asksHere);
  return isHere ? null : "app";
}

/** Shows a message, or gives `null` when none is shown now. */
export type Tell = (placed: PlacedRow, words: Words) => { close(): void } | null;

/** The messages that are up. */
export interface NoticeBoard {
  /** Looks at one row of work, each time it may have changed: never two messages for one. */
  readonly look: (placed: PlacedRow) => void;
  /** Takes back what the page says on which the person is now. */
  readonly arrive: (where: Where) => void;
}

interface Open {
  readonly message: { close(): void };
  readonly about: About;
  readonly placed: PlacedRow;
}

/** Shows messages with `tell`, and remembers what each row showed. */
export function noticeBoard(
  tell: Tell,
  projectName: (placed: PlacedRow) => string | null,
): NoticeBoard {
  const seen = new Map<string, Seen>();
  const open = new Map<string, Open>();
  let shown = 0;
  const close = (key: string) => {
    open.get(key)?.message.close();
    open.delete(key);
  };
  const look = (placed: PlacedRow) => {
    const key = `${placed.environmentId}:${placed.row.workId}`;
    const held = open.get(key);
    if (held && !stillHolds(held.about, placed.row)) close(key);
    const news = noticeFor(seen.get(key), placed.row, projectName(placed));
    seen.set(key, seenOf(placed.row, seen.get(key)));
    if (news === null) return;
    close(key);
    shown += 1;
    const { about, title, body } = news;
    const message = tell(placed, { about, title, body, tag: `${key}:${shown}` });
    if (message) open.set(key, { message, about, placed });
  };
  const arrive = (where: Where) => {
    for (const [key, { about, placed }] of open) {
      if (reachOf(about, placed, where) === null) close(key);
    }
  };
  return { look, arrive };
}

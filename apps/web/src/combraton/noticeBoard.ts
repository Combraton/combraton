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
type Tell = (placed: PlacedRow, words: Words) => { close(): void } | null;

/** A work that a window has shown to the person, and up to when. */
export interface OpenedWork {
  readonly environmentId: string;
  readonly workId: string;
  readonly updatedAt: string;
}

/** What the board needs of the browser. */
interface Ways {
  readonly where: () => Where;
  readonly system: Tell;
  readonly app: Tell;
  /** One small message for all of these, the newest last. It goes by itself. */
  readonly many: (about: About, rows: readonly PlacedRow["row"][]) => void;
  readonly sound: () => void;
  /** Tells the other windows that the person sees this work here. */
  readonly opened: (work: OpenedWork) => void;
  readonly projectName: (placed: PlacedRow) => string | null;
}

/** The messages that are up. */
export interface NoticeBoard {
  /** Looks at one row of work, each time it may have changed: never two messages for one. */
  readonly look: (placed: PlacedRow) => void;
  /**
   * The person came to another page, or back to the window. It takes back what the page says, and
   * tells what nobody could be told of before.
   */
  readonly arrive: () => void;
  /** Another window has shown this work to the person. */
  readonly openedElsewhere: (work: OpenedWork) => void;
}

interface News {
  readonly words: Words;
  readonly placed: PlacedRow;
}
type Messages = Map<string, News & { readonly message: { close(): void } | null }>;

const keyOf = (environmentId: string, workId: string) => `${environmentId}:${workId}`;
// So many small messages stand one below the other.
const MOST = 3;

// Shows what was kept in `messages`. More than a few become one of each kind.
function tellKept(messages: Messages, { app, many }: Ways) {
  const kept = [...messages].filter(([, { message }]) => message === null);
  const abouts = new Set(kept.map(([, { words }]) => words.about));
  for (const about of abouts) {
    const same = kept.filter(([, { words }]) => words.about === about);
    for (const [key] of same) messages.delete(key);
    if (kept.length > MOST && same.length > 1) {
      many(
        about,
        same.map(([, { placed }]) => placed.row),
      );
      continue;
    }
    for (const [key, news] of same) {
      const message = app(news.placed, news.words);
      if (message) messages.set(key, { ...news, message });
    }
  }
}

/** Shows messages in the `ways` there are, and remembers what each row showed. */
export function noticeBoard(ways: Ways): NoticeBoard {
  const seen = new Map<string, Seen>();
  const rows = new Map<string, PlacedRow>();
  // Those that are up, and with `null` those that nobody could be shown yet.
  const messages: Messages = new Map();
  const elsewhere = new Map<string, string>();
  let shown = 0;
  const close = (key: string) => {
    messages.get(key)?.message?.close();
    messages.delete(key);
  };
  const isSeenElsewhere = (key: string, { row }: PlacedRow) =>
    (elsewhere.get(key) ?? "") >= row.updatedAt;
  const isHere = (about: About, placed: PlacedRow) => reachOf(about, placed, ways.where()) === null;
  const sayOpened = ({ environmentId, row: { workId, updatedAt } }: PlacedRow) =>
    ways.opened({ environmentId, workId, updatedAt });

  const look = (placed: PlacedRow) => {
    const key = keyOf(placed.environmentId, placed.row.workId);
    const held = messages.get(key);
    if (held && !stillHolds(held.words.about, placed.row)) close(key);
    const news = noticeFor(seen.get(key), placed.row, ways.projectName(placed));
    seen.set(key, seenOf(placed.row, seen.get(key)));
    rows.set(key, placed);
    if (news === null) return;
    close(key);
    const reach = reachOf(news.about, placed, ways.where());
    if (reach === null) sayOpened(placed);
    if (reach === null || isSeenElsewhere(key, placed)) return;
    ways.sound();
    shown += 1;
    const words = { ...news, tag: `${key}:${shown}` };
    const message = ways[reach](placed, words);
    if (message || reach === "system") messages.set(key, { message, words, placed });
  };
  const arrive = () => {
    for (const placed of rows.values()) if (isHere("asks", placed)) sayOpened(placed);
    for (const [key, { words, placed }] of messages) if (isHere(words.about, placed)) close(key);
    if (ways.where().inFront) tellKept(messages, ways);
  };
  const openedElsewhere = ({ environmentId, workId, updatedAt }: OpenedWork) => {
    const key = keyOf(environmentId, workId);
    elsewhere.set(key, updatedAt);
    const held = messages.get(key);
    if (held && isSeenElsewhere(key, held.placed)) close(key);
  };
  return { look, arrive, openedElsewhere };
}

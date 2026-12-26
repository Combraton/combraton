// Which messages about workflows are up, of the system and of the app. It says what is shown and what
// is taken back, and knows nothing of the browser.
import { type About, noticeFor, type Seen, seenOf, stillHolds } from "@combraton/web";

import { type News, noticeQueue, type Shown, type Words } from "./noticeQueue";
import type { PlacedRow } from "./sidebarRows";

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

/** A work that a window has shown to the person, and up to when. */
export interface OpenedWork {
  readonly environmentId: string;
  readonly workId: string;
  readonly updatedAt: string;
}

/** What the board needs of the browser. A message that is not shown now is `null`. */
interface Ways {
  readonly where: () => Where;
  /** Whether the page has a place for the app's small messages. */
  readonly hasPlace: () => boolean;
  readonly system: (placed: PlacedRow, words: Words) => Shown | null;
  /** Calls `gone` when the message has gone, whatever took it away. */
  readonly app: (placed: PlacedRow, words: Words, gone: () => void) => Shown | null;
  /** One small message for all of these, the newest last. */
  readonly many: (
    about: About,
    rows: readonly PlacedRow["row"][],
    gone: () => void,
  ) => Shown | null;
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
  /** The place for small messages went, with the one that was up. `arrive` tells it once more. */
  readonly placeGone: () => void;
}

const keyOf = ({ environmentId, workId }: Pick<OpenedWork, "environmentId" | "workId">) =>
  `${environmentId}:${workId}`;
const openedOf = ({ environmentId, row: { workId, updatedAt } }: PlacedRow): OpenedWork => ({
  environmentId,
  workId,
  updatedAt,
});
const keyOfRow = (placed: PlacedRow) => keyOf(openedOf(placed));

// The app's small messages. `opened` hears of each that was up, so that no other window repeats it.
const smallMessages = ({ where, hasPlace, app, many, opened }: Ways) =>
  noticeQueue({
    canShow: () => where().inFront && hasPlace(),
    show: ([first, ...others], gone) => {
      if (first === undefined) return null;
      if (others.length === 0) return app(first.placed, first.words, gone);
      const rows = [first, ...others].map(({ placed }) => placed.row);
      return many(first.words.about, rows, gone);
    },
    told: ({ placed }) => opened(openedOf(placed)),
  });

// The messages of the system that are up. They stand until they hold no longer.
function systemMessages({ system }: Ways) {
  const up = new Map<News, Shown>();
  return {
    /** Whether the system shows it. */
    show: (news: News): boolean => {
      const message = system(news.placed, news.words);
      if (message !== null) up.set(news, message);
      return message !== null;
    },
    change: (holds: (news: News) => boolean) => {
      for (const [news, message] of up) {
        if (holds(news)) continue;
        message.close();
        up.delete(news);
      }
    },
  };
}

/** Shows messages in the `ways` there are, and remembers what each row showed. */
export function noticeBoard(ways: Ways): NoticeBoard {
  const seen = new Map<string, Seen>();
  const rows = new Map<string, PlacedRow>();
  const bySystem = systemMessages(ways);
  // Also what nobody could be told yet.
  const inApp = smallMessages(ways);
  const elsewhere = new Map<string, string>();
  let shown = 0;
  const isSeenElsewhere = ({ placed }: Pick<News, "placed">) =>
    (elsewhere.get(keyOfRow(placed)) ?? "") >= placed.row.updatedAt;
  const isHere = (about: About, placed: PlacedRow) => reachOf(about, placed, ways.where()) === null;
  const sayOpened = (placed: PlacedRow) => ways.opened(openedOf(placed));

  // Tells it by the system. It gives back what is left for the app.
  const tell = (placed: PlacedRow, notice: Omit<Words, "tag">): News | null => {
    const reach = reachOf(notice.about, placed, ways.where());
    if (reach === null) sayOpened(placed);
    if (reach === null || isSeenElsewhere({ placed })) return null;
    ways.sound();
    shown += 1;
    const news = { placed, words: { ...notice, tag: `${keyOfRow(placed)}:${shown}` } };
    return reach === "system" && bySystem.show(news) ? null : news;
  };
  const change = (holds: (news: News) => boolean, added?: () => News | null) => {
    bySystem.change(holds);
    inApp.change(holds, added?.() ?? null);
  };
  const look = (placed: PlacedRow) => {
    const key = keyOfRow(placed);
    const notice = noticeFor(seen.get(key), placed.row, ways.projectName(placed));
    seen.set(key, seenOf(placed.row, seen.get(key)));
    // Its page can be open before its row is there.
    if (!rows.has(key) && isHere("asks", placed)) sayOpened(placed);
    rows.set(key, placed);
    const isOther = (one: News) => keyOfRow(one.placed) !== key;
    if (notice !== null) change(isOther, () => tell(placed, notice));
    else change((one) => isOther(one) || stillHolds(one.words.about, placed.row));
  };
  const arrive = () => {
    for (const placed of rows.values()) if (isHere("asks", placed)) sayOpened(placed);
    change(({ words, placed }) => !isHere(words.about, placed));
  };
  const openedElsewhere = (work: OpenedWork) => {
    elsewhere.set(keyOf(work), work.updatedAt);
    change((news) => !isSeenElsewhere(news));
  };
  return { look, arrive, openedElsewhere, placeGone: inApp.lost };
}

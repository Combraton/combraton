// The app's small messages about workflows, one at a time: the app lays its messages on top of each
// other, and only the front one can be read.
import type { About } from "@combraton/web";

import type { PlacedRow } from "./sidebarRows";

/** What a message says. */
export interface Words {
  readonly about: About;
  readonly title: string;
  readonly body: string;
  /** Never used twice: Windows closes a message at once when its tag was used before. */
  readonly tag: string;
}

/** What came about at one work. */
export interface News {
  readonly words: Words;
  readonly placed: PlacedRow;
}

/** A message that is up. */
export interface Shown {
  readonly close: () => void;
}

interface Ways {
  /** Whether the person would see a message now. */
  readonly canShow: () => boolean;
  /**
   * Shows one message for all of these, which are of one kind. It calls `gone` when the message has
   * gone, whatever took it away, and gives `null` when none is shown.
   */
  readonly show: (news: readonly News[], gone: () => void) => Shown | null;
  /** The message for this has been up in front of the person. */
  readonly told: (news: News) => void;
}

/** So many wait for one message each. More become one of each kind. */
const MOST = 3;

const aboutOf = ([first]: readonly News[]) => first?.words.about;
const needsPerson = (news: readonly News[]) =>
  aboutOf(news) === "asks" || aboutOf(news) === "paused";

// A server that is there again says all at once, in the order of its list.
const timeOf = ([first]: readonly News[]) => first?.placed.row.updatedAt ?? "";
const oldestFirst = (waiting: readonly (readonly News[])[]) =>
  waiting.toSorted((one, other) => timeOf(one).localeCompare(timeOf(other)));

function oneOfEachKind(waiting: readonly (readonly News[])[]): readonly (readonly News[])[] {
  if (waiting.flat().length <= MOST) return waiting;
  const abouts = [...new Set(waiting.map(aboutOf))];
  return abouts.map((about) => waiting.filter((news) => aboutOf(news) === about).flat());
}

/** Keeps what is not told yet, and shows the next when the message before it has gone. */
export function noticeQueue({ canShow, show, told }: Ways) {
  // What became one message stays one.
  let waiting: readonly (readonly News[])[] = [];
  let up: { news: readonly News[]; close: () => void } | null = null;

  const next = () => {
    if (up !== null || !canShow()) return;
    waiting = oneOfEachKind(oldestFirst(waiting));
    const news = waiting.find(needsPerson) ?? waiting[0];
    if (news === undefined) return;
    waiting = waiting.filter((one) => one !== news);
    const now = { news, close: () => {} };
    up = now;
    const message = show(news, () => {
      if (up !== now) return;
      up = null;
      now.news.forEach(told);
      next();
    });
    if (message !== null) now.close = message.close;
    else {
      up = null;
      next();
    }
  };

  return {
    /** The one that was up went without a word, with its place on the page. It waits again. */
    lost: () => {
      if (up === null) return;
      const { news, close } = up;
      waiting = [news, ...waiting];
      up = null;
      // Where the place comes back with what stood in it, there would be two.
      close();
    },
    /** Takes out what does not hold any more, puts `added` to the end, and goes on. */
    change: (holds: (news: News) => boolean, added: News | null = null) => {
      const left = waiting.map((news) => news.filter(holds)).filter(({ length }) => length > 0);
      waiting = added === null ? left : [...left, [added]];
      if (up !== null) {
        up.news = up.news.filter(holds);
        if (up.news.length === 0) up.close();
      }
      next();
    },
  };
}

// A board whose messages are written down, for the tests of when a person is told what.
import type { WorkRow } from "@combraton/drawing/views";

import { noticeBoard, type OpenedWork, type Where } from "./noticeBoard";
import type { Words } from "./noticeQueue";
import type { PlacedRow } from "./sidebarRows";

/** A work at work as the sidebar has it, but for what the test says. */
export const row = (change: Partial<WorkRow>): PlacedRow =>
  ({
    environmentId: "server-1",
    row: {
      workId: "work-1",
      title: "retry",
      state: "running",
      requests: 0,
      requestIds: [],
      pausedRunIds: [],
      archived: false,
      startedFromChat: null,
      now: "Codex builds.",
      updatedAt: "2026-12-24T10:00:00.000Z",
      chats: [],
      heldChatIds: [],
      ...change,
    },
  }) as PlacedRow;

/** The page of the work of `row`. */
export const onIt = { environmentId: "server-1", workId: "work-1" };
/** The page of another work. */
export const elsewhere = { environmentId: "server-1", workId: "another" };

// Where the person is, and whether the page has a place for small messages.
function aPage(where: Where) {
  let now = { where, hasPlace: true };
  return {
    where: () => now.where,
    hasPlace: () => now.hasPlace,
    change: (next: Partial<typeof now>) => void (now = { ...now, ...next }),
  };
}

/**
 * A board whose messages are written down, and a way to say what a row shows next and where the
 * person is. The system shows messages only where `system` says so.
 */
export function watching(start: Where = { inFront: true, page: {} }, system = true) {
  const shown: (Words & { closed: boolean; by: string })[] = [];
  const many: string[][] = [];
  const opened: OpenedWork[] = [];
  const page = aPage(start);
  // The one small message that is up, and what is to be told when it goes.
  let goes: (() => void) | null = null;
  const show = (by: string) => (_placed: PlacedRow, words: Words, gone?: () => void) => {
    const message = { ...words, closed: false, by };
    shown.push(message);
    const close = () => {
      message.closed = true;
      gone?.();
    };
    if (by === "app") goes = close;
    return { close };
  };
  const board = noticeBoard({
    ...page,
    system: system ? show("system") : () => null,
    app: show("app"),
    many: (about, rows, gone) => {
      many.push([about, ...rows.map(({ title }) => title)]);
      goes = gone;
      return { close: gone };
    },
    sound: () => undefined,
    opened: (work) => void opened.push(work),
    projectName: () => "fernpost",
  });
  const goTo = (next: Where) => {
    page.change({ where: next });
    board.arrive();
  };
  const see = (change: Partial<WorkRow>) => board.look(row(change));
  /** The small message that is up goes: its time is over, or the person closed it. */
  const itGoes = () => goes?.();
  /** The page of an error comes, which has no place for messages, and goes again. */
  const crash = () => {
    page.change({ hasPlace: false });
    goes = null;
    board.placeGone();
  };
  const tryAgain = () => {
    page.change({ hasPlace: true });
    board.arrive();
  };
  return { ...board, see, shown, many, opened, goTo, itGoes, crash, tryAgain };
}

/** What a row shows while a step asks the person. */
export const asking = { state: "needsYou", requests: 1, requestIds: ["first"] } as const;
/** What a row shows when its run stopped by itself. */
export const paused = { state: "paused", pausedRunIds: ["run-1"] } as const;

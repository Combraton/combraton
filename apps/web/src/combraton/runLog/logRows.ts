// The log of all steps as one list: the lines of the chats and of the run in the order of time, and at
// their place the lines that are not loaded.
import { ThreadId } from "@combraton-base/contracts";
import { type ChatShow, dayOf, type LogChat, type LogLine, type LogProps } from "@combraton/web";

import { type EarlierInput, heldBackIn } from "../chatHistory";
import {
  type Asked,
  type ChatRow,
  createChatRows,
  itemsOfRun,
  type LoadedChat,
  timeOf,
} from "./chatLogRows";

export type { ChatRow, LoadedChat } from "./chatLogRows";

/** A line of the run itself. */
interface OwnRow {
  readonly kind: "own";
  readonly key: string;
  readonly at: string;
  readonly line: LogLine;
}

/** A chat of which nothing is loaded yet. */
export interface ClosedRow {
  readonly kind: "closed";
  readonly key: string;
  readonly at: string;
  readonly chat: LogChat;
  readonly state: LoadedChat["state"];
}

/** Lines that the server holds back, with what to ask for to get them. */
export interface HeldRow {
  readonly kind: "held";
  readonly key: string;
  readonly at: string;
  readonly chat: LogChat;
  /** `null` when nobody knows how many. */
  readonly count: number | null;
  readonly ask: EarlierInput;
}

/** Stands before the first line of a new day. */
interface DayRow {
  readonly kind: "day";
  readonly key: string;
  readonly at: string;
}

/** One line of the list. */
export type LogRow = OwnRow | ChatRow | ClosedRow | HeldRow | DayRow;

const keeps: Readonly<Record<ChatShow, readonly LogLine["is"][]>> = {
  everything: ["wrong", "said", "other"],
  problems: ["wrong"],
  messages: ["said"],
};

function ownRows(lines: readonly LogLine[], { show, query }: Asked): readonly OwnRow[] {
  const words = query.toLowerCase();
  return lines
    .filter(({ is, words: text }) => keeps[show].includes(is) && text.toLowerCase().includes(words))
    .map((line) => ({ kind: "own", key: line.key, at: line.at, line }));
}

// Older turns. Those from before this run belong to another story.
function olderTurns(loaded: LoadedChat): readonly HeldRow[] {
  const { chat, items, earlier } = loaded;
  const first = items[0];
  if (earlier === null || (first && timeOf(first) < chat.from)) return [];
  const key = `older ${chat.chatId}`;
  return [{ kind: "held", key, at: chat.from, chat, count: null, ask: earlier }];
}

/** Where a long turn holds lines back. */
function heldWork(loaded: LoadedChat): readonly (HeldRow & { readonly anchor: string })[] {
  const { chat } = loaded;
  const ofRun = itemsOfRun(loaded);
  return heldBackIn(ofRun).map(({ workAnchorId, count }) => {
    const at = ofRun.find(({ sourceItemId }) => sourceItemId === workAnchorId);
    const threadId = ThreadId.make(chat.chatId);
    const key = `held ${chat.chatId} ${workAnchorId}`;
    const ask = { threadId, workAnchorId, detach: true };
    return {
      kind: "held",
      key,
      at: at ? timeOf(at) : chat.from,
      chat,
      count,
      ask,
      anchor: workAnchorId,
    };
  });
}

const inOrder = (rows: readonly LogRow[]) =>
  rows.toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

// The server sends the newest lines of a long turn first, so what is missing comes right after the
// line that stands for it. When a filter hides that line, the time says where.
function withHeld(rows: readonly LogRow[], held: ReturnType<typeof heldWork>): readonly LogRow[] {
  return held.reduce((so, { anchor, ...row }) => {
    const isAnchor = (one: LogRow) =>
      one.kind === "chat" && one.items.some(({ sourceItemId }) => sourceItemId === anchor);
    const at = so.findIndex(isAnchor);
    const later = so.findIndex((one) => one.at > row.at);
    const place = at >= 0 ? at + 1 : later >= 0 ? later : so.length;
    return so.toSpliced(place, 0, row);
  }, rows);
}

const withDays = (rows: readonly LogRow[]): readonly LogRow[] =>
  rows.flatMap((row, index) => {
    const before = rows[index - 1];
    if (before === undefined || dayOf(before.at) === dayOf(row.at)) return [row];
    return [{ kind: "day", key: `day ${dayOf(row.at)}`, at: row.at }, row];
  });

// What is known of the run and of its chats together.
function stateOf(own: LogProps["own"], chats: readonly LoadedChat[]): LogProps["own"] {
  const states = [own, ...chats.map(({ state }) => state)];
  if (states.includes("failed")) return "failed";
  return states.includes("loading") || states.includes("closed") ? "loading" : "there";
}

const everything: Asked = { show: "everything", query: "", read: new Map() };

// Whether a chat has no line of its step in this run, and will get none. It keeps the answer, because
// it has to make the lines for it.
function createIsSilent() {
  const known = new Map<string, Pick<LoadedChat, "items"> & { from: string; isSilent: boolean }>();
  return (loaded: LoadedChat): boolean => {
    const { chat, state, items } = loaded;
    if (state !== "there" || chat.isWorking) return false;
    const before = known.get(chat.chatId);
    if (before?.items === items && before.from === chat.from) return before.isSilent;
    const rows = [
      ...olderTurns(loaded),
      ...heldWork(loaded),
      ...createChatRows()(loaded, everything),
    ];
    const isSilent = rows.length === 0;
    known.set(chat.chatId, { items, from: chat.from, isSilent });
    return isSilent;
  };
}

/** Makes the list. It keeps what it made of each chat, so that a new line costs only itself. */
export function createLogRows() {
  const isSilent = createIsSilent();
  // What an agent handed in stands there only when its chat tells nothing.
  const isShown = ({ silentChat }: LogLine, chats: readonly LoadedChat[]) =>
    silentChat === undefined ||
    chats.some((loaded) => loaded.chat.chatId === silentChat && isSilent(loaded));
  const makers = new Map<string, ReturnType<typeof createChatRows>>();
  const makerOf = (chatId: string) => {
    const maker = makers.get(chatId) ?? createChatRows();
    makers.set(chatId, maker);
    return maker;
  };
  return ({
    chats,
    lines,
    own,
    ...asked
  }: Asked & Pick<LogProps, "lines" | "own"> & { readonly chats: readonly LoadedChat[] }) => {
    const isWhole = asked.show === "everything" && asked.query === "";
    const missing: LogRow[] = [];
    const held = chats.filter(({ state }) => state === "there").flatMap(heldWork);
    const shown = lines.filter((line) => isShown(line, chats));
    const found: LogRow[] = [...ownRows(shown, asked)];
    for (const loaded of chats) {
      const { chat, state } = loaded;
      if (state !== "there") {
        const key = `closed ${chat.chatId}`;
        // While something is looked for, each chat is opened anyway.
        if (isWhole || state === "failed" || state === "deleted")
          missing.push({ kind: "closed", key, at: chat.from, chat, state });
        continue;
      }
      missing.push(...olderTurns(loaded));
      found.push(...makerOf(chat.chatId)(loaded, asked));
    }
    return {
      // What is missing comes before the line of the same moment.
      rows: withDays(withHeld(inOrder([...missing, ...found]), held)),
      count: found.length,
      state: stateOf(own, chats),
      /** Every line of the run is there, so "nothing" can be said about all of it. */
      whole:
        own === "there" &&
        missing.length + held.length === 0 &&
        chats.every(({ state }) => state === "there"),
    };
  };
}

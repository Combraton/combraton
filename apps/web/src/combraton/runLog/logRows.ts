// The log of all steps as one list: the lines of the chats and of the run in the order of time, and at
// their place the lines that are not loaded.
import { ThreadId } from "@combraton-base/contracts";
import type { ChatShow, LogChat, LogLine } from "@combraton/web";

import type { EarlierInput } from "../chatHistory";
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

/** One line of the list. */
export type LogRow = OwnRow | ChatRow | ClosedRow | HeldRow;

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

/** Where a long turn holds lines back, before the one that stands for them. */
function heldWork(loaded: LoadedChat): readonly HeldRow[] {
  const { chat } = loaded;
  return itemsOfRun(loaded).flatMap((one) => {
    const count = one.item.deferredWork?.itemCount;
    if (count === undefined) return [];
    const threadId = ThreadId.make(chat.chatId);
    const key = `held ${chat.chatId} ${one.sourceItemId}`;
    const ask = { threadId, workAnchorId: one.sourceItemId };
    return [{ kind: "held", key, at: timeOf(one), chat, count, ask } as const];
  });
}

const inOrder = (rows: readonly LogRow[]) =>
  rows.toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

/** Makes the list. It keeps what it made of each chat, so that a new line costs only itself. */
export function createLogRows() {
  const makers = new Map<string, ReturnType<typeof createChatRows>>();
  const makerOf = (chatId: string) => {
    const maker = makers.get(chatId) ?? createChatRows();
    makers.set(chatId, maker);
    return maker;
  };
  return ({
    chats,
    lines,
    ...asked
  }: Asked & { readonly chats: readonly LoadedChat[]; readonly lines: readonly LogLine[] }) => {
    const isWhole = asked.show === "everything" && asked.query === "";
    const missing: LogRow[] = [];
    const found: LogRow[] = [...ownRows(lines, asked)];
    for (const loaded of chats) {
      const { chat, state } = loaded;
      if (state !== "there") {
        const key = `closed ${chat.chatId}`;
        // While something is looked for, each chat is opened anyway.
        if (isWhole || state === "failed" || state === "deleted")
          missing.push({ kind: "closed", key, at: chat.from, chat, state });
        continue;
      }
      missing.push(...olderTurns(loaded), ...heldWork(loaded));
      found.push(...makerOf(chat.chatId)(loaded, asked));
    }
    return {
      // What is missing comes before the line of the same moment.
      rows: inOrder([...missing, ...found]),
      count: found.length,
      /** Every line of the run is there, so "nothing" can be said about all of it. */
      whole: missing.length === 0 && chats.every(({ state }) => state === "there"),
    };
  };
}

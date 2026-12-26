// The goal of a work that is a drawing of a normal chat. Nobody typed one: it is what was asked there.
import { keysHidden, oneLine } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { Chats, type SaidInChat } from "./chats.ts";
import { LONGEST_WORDS } from "./goal.ts";
import type { WorkRecord } from "./records.ts";

// For the sentences that say what is left out.
const ROOM = 200;

const cut = (text: string, most: number) =>
  text.length <= most
    ? text
    : `${text.slice(0, most)}\n[The rest of this message is left out here, because it is long.]`;

// Other agents get only the text, so they are told that there was more.
const withFiles = ({ text, files = [] }: SaidInChat) => {
  const names = files.map((name) => JSON.stringify(oneLine(name))).join(", ");
  const attached = names === "" ? [] : [`[Attached in the chat, and not here: ${names}]`];
  return [...(text === null ? [] : [text]), ...attached].join("\n");
};

/**
 * The messages of a chat as one goal: the first, and as many of the last ones as fit. Other agents
 * and the receipt get it, so keys go first: half of one would not be found any more.
 */
export function goalOfMessages(said: readonly SaidInChat[]): string {
  const all = said
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .map((one) => keysHidden(withFiles(one)))
    .filter((text) => text !== "");
  const whole = all.join("\n\n");
  if (whole.length <= LONGEST_WORDS) return whole;
  const most = all.length === 1 ? LONGEST_WORDS - ROOM : LONGEST_WORDS / 2 - ROOM;
  const [first = "", ...later] = all.map((text) => cut(text, most));
  let room = LONGEST_WORDS - ROOM - first.length;
  const last: string[] = [];
  for (const text of later.toReversed()) {
    room -= text.length + 2;
    if (room < 0) break;
    last.unshift(text);
  }
  const left = later.length - last.length;
  const messages = left === 1 ? "1 message in between is" : `${left} messages in between are`;
  const gap = left === 0 ? [] : [`[${messages} left out here, because the chat is long.]`];
  return [first, ...gap, ...last].join("\n\n");
}

/** What the person asked for in a chat, or `null` when it cannot be read. */
export const goalOfChat = Effect.fn("goalOfChat")(
  function* (chatId: string) {
    return goalOfMessages(yield* (yield* Chats).personSaid(chatId));
  },
  Effect.catch((error) =>
    Effect.logWarning("What was asked in a chat could not be read", error).pipe(Effect.as(null)),
  ),
);

/** What the page of a chat shows as its goal. A drawing that is made from the chat gets the same. */
export const chatGoal = Effect.fn("chatGoal")(function* ({ chatId }: { readonly chatId: string }) {
  return { goal: yield* goalOfChat(chatId) };
});

/**
 * The goal that somebody typed for a work. `null` for a drawing of a chat: its goal is what the chat
 * says when a run begins, and each run keeps the one it was given.
 */
export const typedFor = ({ goal, origin }: Pick<WorkRecord, "goal" | "origin">): string | null =>
  goal === "" && origin.kind === "chat" ? null : goal;

/** What a page showed last of the goal in a chat, or `null` when it only had the drawing's name. */
export const lastRead = ({ goal, title }: Pick<WorkView, "goal" | "title">): string | null =>
  goal === title ? null : goal;

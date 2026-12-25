// What the agent of a chat does at this moment, for those who look at the drawing and not at the chat.
import { turnItemIsWorkspacePreparation } from "@combraton-base/client-runtime/state/turn-item-presentation";
import { type OrchestrationV2TurnItem, ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { doingWords, filesRead, readingWords } from "./doingWords.ts";
import { cannot } from "./stepChats.ts";

type Item = OrchestrationV2TurnItem;

/** So long an action that has ended is still told. Most take less time than it takes to read them. */
const LINGER = "5 seconds";

// All else in a chat, such as what the agent says, is no action, and the last one stays.
const actions: readonly Item["type"][] = [
  "command_execution",
  "file_change",
  "file_search",
  "web_search",
  "dynamic_tool",
  "subagent",
];
const atWork: readonly Item["status"][] = ["idle", "pending", "running", "waiting"];

interface Now {
  readonly newest: Item | null;
  /** The actions that go on, the oldest first. */
  readonly open: ReadonlyMap<string, Item>;
  readonly words: string | null;
}

const nothingYet: Now = { newest: null, open: new Map(), words: null };

function wordsNow(item: Item, open: Now["open"]): string | null {
  if (filesRead(item) === null) return doingWords(item);
  return readingWords([...open.values(), item].flatMap((one) => filesRead(one) ?? []));
}

function takeIn(now: Now, item: Item): Now {
  const isNewest = !now.open.has(item.id) || now.newest?.id === item.id;
  const isOver = !atWork.includes(item.status);
  const open = new Map(now.open);
  if (isOver) open.delete(item.id);
  else open.set(item.id, item);
  if (!isNewest) return { ...now, open };
  // Files that were read together end one after the other. Their number stays.
  const isSame = isOver && now.newest?.id === item.id && filesRead(item) !== null;
  return { newest: item, open, words: isSame ? now.words : wordsNow(item, open) };
}

const lastOf = ({ open }: Now): string | null => {
  const last = [...open.values()].at(-1);
  return last === undefined ? null : wordsNow(last, open);
};

/** What an agent does, from the lines of its chat as they change. `null`: nothing that has words. */
export const doingOf = <E, R>(
  items: Stream.Stream<Item, E, R>,
): Stream.Stream<string | null, E, R> =>
  items.pipe(
    // The app gets the folder ready before the agent begins, and writes that down as a command.
    Stream.filter((item) => actions.includes(item.type) && !turnItemIsWorkspacePreparation(item)),
    Stream.mapAccum(
      () => nothingYet,
      (before, item) => {
        const now = takeIn(before, item);
        return [now, [now]] as const;
      },
    ),
    Stream.switchMap((now) => {
      const { newest, open, words } = now;
      if (newest !== null && open.has(newest.id)) return Stream.make(words);
      const later = Effect.as(Effect.sleep(LINGER), lastOf(now));
      return Stream.concat(Stream.make(words), Stream.fromEffect(later));
    }),
    Stream.changes,
  );

/** The same for a chat of the app, from now on. */
export const doingIn = (chatId: string) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      const threadId = ThreadId.make(chatId);
      const failed = cannot("What the agent does could not be read.");
      const afterSequence = yield* threads
        .getThreadEventSequence(threadId)
        .pipe(Effect.mapError(failed));
      return threads
        .streamStoredEventsFrom({ threadId, afterSequence, eventType: "turn-item.updated" })
        .pipe(
          Stream.mapError(failed),
          Stream.map(({ event }) => event),
          Stream.filter((event) => event.type === "turn-item.updated"),
          Stream.map(({ payload }) => payload),
          doingOf,
        );
    }),
  );

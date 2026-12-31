// What the agent of a chat does at this moment, for those who look at the drawing and not at the chat.
import { turnItemIsWorkspacePreparation } from "@combraton-base/client-runtime/state/turn-item-presentation";
import { type OrchestrationV2TurnItem, ThreadId } from "@combraton-base/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { doingWords, filesRead, readingWords, withoutOwnFolder } from "./doingWords.ts";
import { cannot, chatOf } from "./stepChats.ts";

type Item = OrchestrationV2TurnItem;

/** So long an action that has ended is still told. Most take less time than it takes to read them. */
const LINGER = 5000;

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
  readonly ended: ReadonlySet<string>;
  readonly words: string | null;
  /** When the words of the newest action go, although nothing new began. `null` while it goes on. */
  readonly until: number | null;
}

const nothingYet: Now = {
  newest: null,
  open: new Map(),
  ended: new Set(),
  words: null,
  until: null,
};

function wordsNow(item: Item, open: Now["open"]): string | null {
  if (filesRead(item) === null) return doingWords(item);
  return readingWords([...open.values(), item].flatMap((one) => filesRead(one) ?? []));
}

const readsOnly = (item: Item | null): boolean => item !== null && filesRead(item) !== null;

// The words of an action that is new, or that was the newest already.
function newestWords(now: Now, item: Item, open: Now["open"]): string | null {
  // One that the person refused, or that could not start, never ran.
  if (item.toolNonExecutionKind !== undefined) return null;
  // Files that were read together end one after the other. Their number stays.
  const isSame = !open.has(item.id) && now.newest?.id === item.id && readsOnly(item);
  return isSame ? now.words : wordsNow(item, open);
}

function takeIn(now: Now, item: Item, at: number): Now {
  const isOver = now.ended.has(item.id) || !atWork.includes(item.status);
  const open = new Map(now.open);
  if (isOver) open.delete(item.id);
  else open.set(item.id, item);
  const ended = isOver && !now.ended.has(item.id) ? new Set(now.ended).add(item.id) : now.ended;
  const isNewest = now.newest?.id === item.id || !(now.open.has(item.id) || now.ended.has(item.id));
  // A file that the agent was not allowed to read was counted with the others.
  const wasCounted =
    ended !== now.ended &&
    item.toolNonExecutionKind !== undefined &&
    readsOnly(item) &&
    readsOnly(now.newest);
  if (!isNewest && !wasCounted) return { ...now, open, ended };
  const words = newestWords(now, item, open);
  const isTold = now.newest?.id === item.id && now.until !== null && now.words === words;
  const until = isOver ? (isTold ? now.until : at + LINGER) : null;
  return { newest: item, open, ended, words, until };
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
    Stream.mapAccumEffect(
      () => nothingYet,
      (before, item) =>
        Effect.map(Clock.currentTimeMillis, (at) => {
          const now = takeIn(before, item, at);
          return [now, [{ now, left: now.until === null ? null : now.until - at }]] as const;
        }),
    ),
    // What else goes on in the chat does not make the time longer that is left.
    Stream.switchMap(({ now, left }) => {
      if (left === null) return Stream.make(now.words);
      if (left <= 0) return Stream.make(lastOf(now));
      const later = Effect.as(Effect.sleep(left), lastOf(now));
      return Stream.concat(Stream.make(now.words), Stream.fromEffect(later));
    }),
    Stream.changes,
  );

/** The same for a chat of the app, from now on. */
export const doingIn = (chatId: string) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      const threadId = ThreadId.make(chatId);
      const { worktreePath } = yield* chatOf(chatId);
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
          Stream.map(({ payload }) => withoutOwnFolder(payload, worktreePath)),
          doingOf,
        );
    }),
  );

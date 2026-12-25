// The lines of one chat for the log: which of them belong there, and what the timeline draws for each.
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { toolGroupAction } from "@combraton-base/client-runtime/work-log/presentation";
import { resolveCombratonMcpToolId } from "@combraton-base/shared/combratonMcpToolPresentation";
import type { ChatShow, LogChat } from "@combraton/web";
import * as DateTime from "effect/DateTime";

import {
  deriveMessagesTimelineRows,
  type MessagesTimelineRow,
} from "../../components/chat/MessagesTimeline.logic";
import {
  deriveTimelineEntriesFromVisibleTurnItemsWithState,
  type TimelineEntriesProjection,
  type TimelineEntry,
} from "../../session-logic";
import type { EarlierInput } from "../chatHistory";
import { shownItems } from "../chatProblems";
import { linesWith, type ReadLines } from "../chatSearch";
import { withRan } from "./ranCommand";
import { withShortPaths } from "./shortPaths";

type Item = OrchestrationV2ProjectedTurnItem;

/** A chat of the log, as far as it is loaded. */
export interface LoadedChat {
  readonly chat: LogChat;
  readonly items: readonly Item[];
  /** "closed" until somebody looks at its lines. */
  readonly state: "closed" | "loading" | "there" | "failed" | "deleted";
  /** What to ask for when the chat has older turns that are not loaded. */
  readonly earlier: EarlierInput | null;
  /** The folder in which it works, when it is known. */
  readonly folder: string | null;
}

/** One line of a chat, or some small ones together, and what the timeline draws for it. */
export interface ChatRow {
  readonly kind: "chat";
  readonly key: string;
  readonly at: string;
  readonly chat: LogChat;
  readonly folder: string | null;
  readonly items: readonly Item[];
  readonly entries: readonly TimelineEntry[];
  readonly rows: readonly MessagesTimelineRow[];
}

/** What the lines are asked for. */
export interface Asked {
  readonly show: ChatShow;
  readonly query: string;
  readonly read: ReadLines;
}

// A start is written down a moment after the agent has begun.
const early = 5000;
const together = 3;
const atWork = ["idle", "pending", "running", "waiting"];
const small = ["read", "code-search", "file-search", "search"];

const isBrief = ({ item }: Item): boolean =>
  item.type === "user_message" &&
  item.createdBy !== "user" &&
  (item.creationSource === "server" || item.creationSource === "provider");

// The agent hands in its result with a tool of the app. What it said stands in the log already.
const isResult = ({ item }: Item): boolean =>
  item.type === "dynamic_tool" &&
  item.status === "completed" &&
  resolveCombratonMcpToolId(item.toolName) === "combraton_submit_output";

/** When a line began, or was last changed when nobody knows. */
export const timeOf = ({ item }: Item): string =>
  DateTime.formatIso(item.startedAt ?? item.updatedAt);

const isAtWork = ({ item }: Item): boolean =>
  item.type !== "assistant_message" && atWork.includes(item.status);

// The timeline leaves out what still works while nobody works. After its step is over such a line was
// cut short. An item never changes, so each gets one such copy.
const cutShort = new WeakMap<Item, Item>();
function asCutShort(one: Item): Item {
  const made = cutShort.get(one) ?? { ...one, item: { ...one.item, status: "interrupted" } };
  cutShort.set(one, made);
  return made;
}

/** The lines of a chat that tell what its step did in this run. */
export function itemsOfRun({ chat, items, folder }: LoadedChat): readonly Item[] {
  const from = Date.parse(chat.from) - early;
  return items.flatMap((one) => {
    if (one.visibility === "inherited" || Date.parse(timeOf(one)) < from) return [];
    if (isBrief(one) || isResult(one)) return [];
    if (!isAtWork(one)) return [withShortPaths(one, folder)];
    // What an agent does this moment stands at the end of the log, and no chat shows it twice.
    return chat.isWorking ? [] : [withShortPaths(asCutShort(one), folder)];
  });
}

/** The lines that a filter or a search looks through. */
export const lookedThrough = (loaded: LoadedChat, show: ChatShow): readonly Item[] =>
  shownItems(itemsOfRun(loaded), show);

const isSmall = (entry: TimelineEntry): boolean =>
  entry.kind === "work" &&
  !entry.entry.projectedItem?.item.deferredWork &&
  small.includes(toolGroupAction(entry.entry));

// Small actions that follow each other stand together from three on. All else stands alone.
function grouped(entries: readonly TimelineEntry[], isWhole: boolean): readonly TimelineEntry[][] {
  const groups: TimelineEntry[][] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (isWhole && last?.[0] && isSmall(entry) && isSmall(last[0])) last.push(entry);
    else groups.push([entry]);
  }
  return groups.flatMap((group) =>
    group.length < together ? group.map((entry) => [entry]) : [group],
  );
}

const noDiffs: readonly never[] = [];

/** What the timeline draws for these entries alone, with the groups that are open. */
export const rowsForEntries = (
  timelineEntries: readonly TimelineEntry[],
  expandedWorkGroupIds: ReadonlySet<string> = new Set(),
): readonly MessagesTimelineRow[] =>
  deriveMessagesTimelineRows({
    timelineEntries,
    expandedWorkGroupIds,
    isWorking: false,
    turnDiffSummaries: noDiffs,
    supportsConversationRollback: false,
  }).map(withRan);

const itemOf = (entry: TimelineEntry): Item | undefined =>
  entry.kind === "work"
    ? entry.entry.projectedItem
    : entry.kind === "message" || entry.kind === "event"
      ? entry.projectedItem
      : undefined;

/** Turns the lines of one chat into rows. It keeps what it made, so that a new line costs only itself. */
export function createChatRows() {
  let before: TimelineEntriesProjection | null = null;
  const made = new Map<string, ChatRow>();

  const rowOf = (
    { chat, folder }: LoadedChat,
    entries: readonly TimelineEntry[],
    at: string,
  ): ChatRow | null => {
    const key = `${chat.chatId} ${entries.map(({ id }) => id).join(" ")}`;
    const old = made.get(key);
    const isSame = old?.entries.every((entry, index) => entry === entries[index]);
    const isSamePlace = old?.chat.stepId === chat.stepId && old.folder === folder;
    if (old && isSame && old.at === at && isSamePlace) return old;
    const rows = rowsForEntries(entries);
    if (rows.length === 0) return null;
    const items = entries.map(itemOf).filter((one) => one !== undefined);
    const row: ChatRow = { kind: "chat", key, at, chat, folder, items, entries, rows };
    made.set(key, row);
    return row;
  };

  return (loaded: LoadedChat, { show, query, read }: Asked): readonly ChatRow[] => {
    const items = [...lookedThrough(loaded, show)];
    const visibleTurnItems = query === "" ? items : linesWith(items, query, read);
    before = deriveTimelineEntriesFromVisibleTurnItemsWithState(
      { visibleTurnItems, optimisticMessages: noDiffs },
      before,
    );
    // A chat keeps its own order, also when two lines have times that say otherwise.
    let at = loaded.chat.from;
    const isWhole = show === "everything" && query === "";
    return grouped(before.entries, isWhole).flatMap((entries) => {
      const began = entries[0]?.createdAt ?? at;
      if (began > at) at = began;
      return rowOf(loaded, entries, at) ?? [];
    });
  };
}

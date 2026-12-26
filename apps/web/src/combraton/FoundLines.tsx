// The lines of a step's chat that the person asked for: with a word in them, only what went wrong, or
// only what was said.
import type { OrchestrationV2ProjectedTurnItem, ScopedThreadRef } from "@combraton-base/contracts";
import { turnItemDetailRevision } from "@combraton-base/client-runtime/work-log/item-detail";
import { type ChatShow, LinesFound } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import {
  createContext,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { orchestrationEnvironment } from "../state/orchestration";
import { environmentPresentations } from "../state/presentation";
import { useAtomQueryRunner } from "../state/use-atom-query-runner";
import { heldBackIn } from "./chatHistory";
import { markWords } from "./chatMarks";
import { shownItems } from "./chatProblems";
import { linesWith, notSearched } from "./chatSearch";
import { createLineReader } from "./lineReader";
import { HeldLines } from "./runLog/MissingLines";

type Lines = readonly OrchestrationV2ProjectedTurnItem[];

/** Which lines of a chat to show. */
export interface ChatFilter {
  readonly show: ChatShow;
  /** Only lines with these words. Empty for all. */
  readonly query: string;
  /** Grows each time the person asks for the end of the lines again. */
  readonly asked: number;
  /** The requests that have their buttons above the chat already. */
  readonly askedAbove?: readonly string[] | undefined;
}

/** What the panel around a step's chat asks for. `null` where a chat stands alone. */
export const ChatFilterContext = createContext<ChatFilter | null>(null);

/** Whether the filter leaves the chat as it is. */
export const showsAll = ({ show, query }: ChatFilter): boolean =>
  show === "everything" && query === "";

/**
 * What the server holds back of `items`, read from it as soon as something is searched. A new search
 * and a connection that is back try again what could not be read.
 */
export function useHeldBack(
  { environmentId }: Pick<ScopedThreadRef, "environmentId">,
  items: Lines,
  query: string,
) {
  const phase = useAtomValue(environmentPresentations.connectionPhaseAtom(environmentId));
  const run = useAtomQueryRunner(orchestrationEnvironment.turnItem, {
    reportFailure: false,
    // Without it the answer to a second try would be the failure that is remembered.
    refresh: true,
  });
  const [reader] = useState(() =>
    createLineReader(async ({ item, sourceThreadId, sourceItemId }) => {
      const input = {
        threadId: sourceThreadId,
        itemId: sourceItemId,
        revision: turnItemDetailRevision(item),
      };
      const answer = await run({ environmentId, input });
      return answer._tag === "Success" ? answer.value.item : null;
    }),
  );
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- reads from the server what the search needs, and stops when nobody searches
  useEffect(() => {
    if (query === "") reader.stop();
    else reader.ask(items, `${phase} ${query}`);
  }, [reader, items, query, phase]);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- nothing is read any more when the chat is left
  useEffect(() => () => reader.stop(), [reader]);
  return useSyncExternalStore(reader.subscribe, reader.now);
}

/** Marks the words in the lines below it, and opens what is folded around one. No words mark nothing. */
export function Marked({
  query,
  children,
}: {
  readonly query: string;
  readonly children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- paints marks over the lines that are on the screen, and removes them on cleanup
  useEffect(
    () => (box.current && query !== "" ? markWords(box.current, query) : undefined),
    [query],
  );
  return (
    <div ref={box} data-chat-search className="relative flex min-h-0 flex-1 flex-col">
      {children}
    </div>
  );
}

// The lines of this chat that the server holds back, so that nobody takes "nothing" for more than it is.
function HeldInChat({
  threadRef: { environmentId, threadId },
  items,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly items: Lines;
}) {
  const box = useRef<HTMLDivElement>(null);
  const held = heldBackIn(items);
  const wasAsked = useRef(false);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- keeps the keyboard here when the pressed button is gone
  useLayoutEffect(() => {
    if (held.length > 0 || !wasAsked.current) return;
    wasAsked.current = false;
    if (document.activeElement === document.body) box.current?.focus();
  });
  return (
    <div ref={box} tabIndex={-1} className="shrink-0 px-4 outline-none">
      {held.map(({ workAnchorId, count }) => (
        <HeldLines
          key={workAnchorId}
          {...{ environmentId, count }}
          of="this chat"
          ask={{ threadId, workAnchorId, detach: true }}
          onLoad={() => {
            wasAsked.current = true;
          }}
        />
      ))}
    </div>
  );
}

/**
 * Hands the lines that `filter` asks for to `children`, with a key that names the question. Above
 * them it says how many there are. In them it marks the words and opens what is folded around one.
 */
export function FoundLines({
  threadRef,
  items,
  whole,
  filter,
  children,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly items: Lines;
  /** All of the chat is loaded. */
  readonly whole: boolean;
  readonly filter: ChatFilter;
  readonly children: (items: OrchestrationV2ProjectedTurnItem[], key: string) => ReactNode;
}) {
  const { show, asked } = filter;
  // The letters stay quick to type while the lines of a long chat follow.
  const query = useDeferredValue(filter.query.trim());
  const held = useHeldBack(threadRef, items, query);
  const kind = shownItems(items, show);
  const found = query === "" ? kind : linesWith(kind, query, held.read);
  // The timeline takes a colon in its key for the address of a chat.
  const key = `step ${threadRef.threadId} ${show} ${asked} ${query.replaceAll(":", " ")}`;
  const count = found.length;
  return (
    <>
      <LinesFound
        {...{ show, query, count, whole }}
        gaps={query === "" ? null : notSearched(kind, held)}
      />
      {showsAll(filter) ? null : <HeldInChat threadRef={threadRef} items={items} />}
      {/* With more to load, the chat stays: it is where the rest is asked for. */}
      {count === 0 && whole ? (
        <div className="min-h-0 flex-1" />
      ) : (
        <Marked query={query}>{children(found, key)}</Marked>
      )}
    </>
  );
}

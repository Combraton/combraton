// The lines of a step's chat that the person asked for: with a word in them, only what went wrong, or
// only what was said.
import type { OrchestrationV2ProjectedTurnItem, ScopedThreadRef } from "@combraton-base/contracts";
import { turnItemDetailRevision } from "@combraton-base/client-runtime/work-log/item-detail";
import { type ChatShow, LinesFound } from "@combraton/web";
import {
  createContext,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { orchestrationEnvironment } from "../state/orchestration";
import { useAtomQueryRunner } from "../state/use-atom-query-runner";
import { markWords } from "./chatMarks";
import { shownItems } from "./chatProblems";
import { linesWith } from "./chatSearch";
import { createOutputReader } from "./outputReader";

type Lines = readonly OrchestrationV2ProjectedTurnItem[];

/** Which lines of a chat to show. */
export interface ChatFilter {
  readonly show: ChatShow;
  /** Only lines with these words. Empty for all. */
  readonly query: string;
  /** Grows each time the person asks for the end of the lines again. */
  readonly asked: number;
}

/** What the panel around a step's chat asks for. `null` where a chat stands alone. */
export const ChatFilterContext = createContext<ChatFilter | null>(null);

/** Whether the filter leaves the chat as it is. */
export const showsAll = ({ show, query }: ChatFilter): boolean =>
  show === "everything" && query === "";

// What the commands among `items` printed, read from the server as soon as something is searched.
function useOutputs({ environmentId }: ScopedThreadRef, items: Lines, wanted: boolean) {
  const run = useAtomQueryRunner(orchestrationEnvironment.turnItem, { reportFailure: false });
  const [reader] = useState(() =>
    createOutputReader(async ({ item, sourceThreadId, sourceItemId }) => {
      const input = {
        threadId: sourceThreadId,
        itemId: sourceItemId,
        revision: turnItemDetailRevision(item),
      };
      const answer = await run({ environmentId, input });
      if (answer._tag !== "Success") return null;
      const found = answer.value.item;
      return found?.type === "command_execution" ? (found.output ?? "") : null;
    }),
  );
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- reads from the server what the search needs, and stops when nobody searches
  useEffect(() => {
    if (wanted) reader.ask(items);
    else reader.stop();
  }, [reader, items, wanted]);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- nothing is read any more when the chat is left
  useEffect(() => () => reader.stop(), [reader]);
  return useSyncExternalStore(reader.subscribe, reader.now);
}

function Marked({ query, children }: { readonly query: string; readonly children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- paints marks over the lines that are on the screen, and removes them on cleanup
  useEffect(() => (box.current ? markWords(box.current, query) : undefined), [query]);
  return (
    <div ref={box} data-chat-search className="relative flex min-h-0 flex-1 flex-col">
      {children}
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
  const { outputs, waiting, missed } = useOutputs(threadRef, items, query !== "");
  const kind = shownItems(items, show);
  const found = query === "" ? kind : linesWith(kind, query, outputs);
  // The timeline takes a colon in its key for the address of a chat.
  const key = `step ${threadRef.threadId} ${show} ${asked} ${query.replaceAll(":", " ")}`;
  const count = found.length;
  return (
    <>
      <LinesFound {...{ show, query, count, whole, waiting, missed }} />
      {/* With more to load, the chat stays: it is where the rest is asked for. */}
      {count === 0 && whole ? (
        <div className="min-h-0 flex-1" />
      ) : (
        <Marked query={query}>{children(found, key)}</Marked>
      )}
    </>
  );
}

// What the app's own chat shows when it is the chat of a step: the lines that the person asked for,
// and on a page of its own the row with which they ask.
import type { OrchestrationV2ProjectedTurnItem, ScopedThreadRef } from "@combraton-base/contracts";
import { ChatTools, workOfChat } from "@combraton/web";
import { type ComponentProps, type ReactNode, use, useState } from "react";

import type { MessagesTimeline } from "../components/chat/MessagesTimeline";
import { useIncrementalTimelineEntries } from "../hooks/useIncrementalTimelineEntries";
import type { TimelineEntriesInput, TimelineEntry } from "../session-logic";
import { useThreadHistory } from "../state/entities";
import { useWorkRows } from "./allWork";
import { isWhole } from "./chatHistory";
import { type ChatFilter, ChatFilterContext, FoundLines, showsAll } from "./FoundLines";
import { RoundsOfChat } from "./RoundLine";

type TimelineChanges = Pick<
  ComponentProps<typeof MessagesTimeline>,
  "timelineEntries" | "displayThreadKey" | "anchorMessageId" | "hideEmptyPlaceholder"
>;

interface LinesProps {
  readonly threadRef: ScopedThreadRef;
  readonly items: readonly OrchestrationV2ProjectedTurnItem[];
  readonly entriesInput: Omit<TimelineEntriesInput, "visibleTurnItems">;
  /** The app's timeline. Without changes it is the whole chat. */
  readonly children: (changes?: TimelineChanges) => ReactNode;
}

const noMessages: TimelineEntriesInput["optimisticMessages"] = [];

function Entries({
  id,
  items,
  entriesInput,
  children,
}: Pick<LinesProps, "entriesInput"> & {
  readonly id: string;
  readonly items: OrchestrationV2ProjectedTurnItem[];
  readonly children: (entries: ReadonlyArray<TimelineEntry>) => ReactNode;
}) {
  const input = { ...entriesInput, visibleTurnItems: items, optimisticMessages: noMessages };
  return children(useIncrementalTimelineEntries(id, input));
}

function Filtered({ threadRef, items, entriesInput, children, filter }: FilteredProps) {
  const whole = isWhole(useThreadHistory(threadRef));
  return (
    <RoundsOfChat items={items} whole={whole}>
      {showsAll(filter) ? (
        children()
      ) : (
        <FoundLines {...{ threadRef, items, whole, filter }}>
          {(found, key) => (
            <Entries key={key} id={key} items={found} entriesInput={entriesInput}>
              {(timelineEntries) =>
                // A key of its own, so that the place in the whole chat is still there afterwards.
                children({
                  timelineEntries,
                  displayThreadKey: key,
                  anchorMessageId: null,
                  hideEmptyPlaceholder: true,
                })
              }
            </Entries>
          )}
        </FoundLines>
      )}
    </RoundsOfChat>
  );
}

type FilteredProps = LinesProps & { readonly filter: ChatFilter };

// The page of a chat has no panel around it that asks, so it gets the same row here.
function OnItsOwnPage(props: LinesProps) {
  const [filter, setFilter] = useState<ChatFilter>({ show: "everything", query: "", asked: 0 });
  const { environmentId, threadId } = props.threadRef;
  const ofStep = workOfChat(useWorkRows(environmentId), threadId) !== null;
  return (
    <>
      {ofStep ? (
        <div className="mx-auto w-full max-w-(--chat-content-max-width)">
          <ChatTools
            show={filter.show}
            query={filter.query}
            onShow={(show) => setFilter({ ...filter, show })}
            onQuery={(query) => setFilter({ ...filter, query })}
          />
        </div>
      ) : null}
      <Filtered {...props} filter={filter} />
    </>
  );
}

/** Stands around the app's timeline. A chat that belongs to no step stays as it is. */
export function StepChatLines({
  threadRef,
  ...props
}: Omit<LinesProps, "threadRef"> & { readonly threadRef: ScopedThreadRef | null }) {
  const filter = use(ChatFilterContext);
  if (threadRef === null) return props.children();
  return filter === null ? (
    <OnItsOwnPage key={threadRef.threadId} threadRef={threadRef} {...props} />
  ) : (
    <Filtered threadRef={threadRef} filter={filter} {...props} />
  );
}

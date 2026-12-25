// What the app's own chat shows when it is the chat of a step: the lines that the person asked for,
// and on a page of its own the row with which they ask. Below a normal chat: what can come next.
import type { OrchestrationV2ProjectedTurnItem, ScopedThreadRef } from "@combraton-base/contracts";
import { type ComponentProps, type ReactNode, use, useState } from "react";

import type { MessagesTimeline } from "../components/chat/MessagesTimeline";
import { useIncrementalTimelineEntries } from "../hooks/useIncrementalTimelineEntries";
import type { TimelineEntriesInput, TimelineEntry } from "../session-logic";
import { useThreadHistory } from "../state/entities";
import { isWhole } from "./chatHistory";
import { ChatEnd } from "./ChatEnd";
import { ChatPageHead } from "./ChatPageHead";
import { type ChatFilter, ChatFilterContext, FoundLines, showsAll } from "./FoundLines";
import { RoundsOfChat } from "./RoundLine";
import { useIsStepChat } from "./stepBox";
import { StepWorkContext } from "./StepWork";

type TimelineChanges = Partial<
  Pick<
    ComponentProps<typeof MessagesTimeline>,
    "timelineEntries" | "displayThreadKey" | "anchorMessageId" | "hideEmptyPlaceholder" | "chatEnd"
  >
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

function Found({ threadRef, items, entriesInput, children, filter }: FoundProps) {
  const whole = isWhole(useThreadHistory(threadRef), items);
  return (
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
  );
}

type FoundProps = LinesProps & { readonly filter: ChatFilter };

const everything: ChatFilter = { show: "everything", query: "", asked: 0 };

/**
 * Stands around the app's timeline. A chat that belongs to no step stays as it is. The timeline has
 * one place, also for a draft and when the chat changes, so only a filter builds another.
 */
export function StepChatLines({
  threadRef,
  ...props
}: Omit<LinesProps, "threadRef"> & { readonly threadRef: ScopedThreadRef | null }) {
  const ofPanel = use(ChatFilterContext);
  const chatId = threadRef?.threadId ?? null;
  const [onPage, setOnPage] = useState({ chatId, filter: everything });
  // Another chat begins with all of its lines.
  if (onPage.chatId !== chatId) setOnPage({ chatId, filter: everything });
  const filter = ofPanel ?? onPage.filter;
  const isStep = useIsStepChat(threadRef?.environmentId ?? null, chatId);
  return (
    <>
      {threadRef !== null && ofPanel === null ? (
        <ChatPageHead
          threadRef={threadRef}
          filter={filter}
          onFilter={(next) => setOnPage({ chatId, filter: next })}
        />
      ) : null}
      <StepWorkContext value={ofPanel !== null || isStep}>
        <RoundsOfChat threadRef={threadRef} isWhole={showsAll(filter)}>
          {threadRef === null || showsAll(filter) ? (
            // The panel beside a drawing has the drawing for what comes next.
            props.children(
              threadRef === null || ofPanel !== null
                ? undefined
                : { chatEnd: <ChatEnd key={chatId} threadRef={threadRef} /> },
            )
          ) : (
            <Found key={chatId} threadRef={threadRef} filter={filter} {...props} />
          )}
        </RoundsOfChat>
      </StepWorkContext>
    </>
  );
}

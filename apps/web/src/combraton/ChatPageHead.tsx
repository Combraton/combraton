// What stands above a step's chat on a page of its own: the row with all steps, the choice of lines,
// and why the step failed.
// In our panel the panel says both.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { ChatFailure, ChatReport, ChatTools, StepRowOfChat, workOfChat } from "@combraton/web";

import { useWorkRows } from "./allWork";
import type { ChatFilter } from "./FoundLines";
import { CombratonScreens } from "./host";
import { ChatProblems } from "./StepChat";
import { useRowOverCanvas } from "./useRowOverCanvas";

interface HeadProps {
  readonly threadRef: ScopedThreadRef;
  readonly filter: ChatFilter;
  readonly onFilter: (filter: ChatFilter) => void;
}

// Why the step failed, with the way to the line.
function Failure({
  threadRef: { environmentId, threadId },
  workId,
  onGo,
}: Pick<HeadProps, "threadRef"> & { readonly workId: string; readonly onGo: () => void }) {
  return (
    <ChatProblems environmentId={environmentId} chatId={threadId}>
      {(problems) => (
        <div className="px-4 pb-2 empty:hidden">
          <ChatFailure workId={workId} chatId={threadId} problems={problems} onGo={onGo} />
        </div>
      )}
    </ChatProblems>
  );
}

/** Nothing for a chat that belongs to no step. */
export function ChatPageHead({ threadRef, filter, onFilter }: HeadProps) {
  const { environmentId, threadId } = threadRef;
  const rowRef = useRowOverCanvas();
  const rows = useWorkRows(environmentId);
  const work = workOfChat(rows, threadId);
  // An earlier path has its chats too, but the list of all work names only those of the newest one.
  const earlier = rows.find(({ heldChatIds }) => heldChatIds.includes(threadId));
  const workId = work?.workId ?? earlier?.workId;
  if (workId === undefined) return null;
  const goToIt = () => onFilter({ show: "problems", query: "", asked: filter.asked + 1 });
  return (
    <CombratonScreens environmentId={environmentId}>
      {/* With large text on a small screen it scrolls, so that the chat keeps its room. */}
      {/* oxlint-disable-next-line combraton/require-centered-scroll-gutter -- the row reaches both edges, and it scrolls only then */}
      <div className="max-h-[50dvh] shrink-0 overflow-y-auto">
        <div ref={rowRef}>
          <StepRowOfChat workId={workId} chatId={threadId} />
        </div>
        {/* As far from both edges as the chat, which keeps clear of the card at its right. */}
        <div className="ps-(--chat-lane-inset-start) pe-(--chat-lane-inset-end)">
          <div className="mx-auto w-full max-w-(--chat-content-max-width)">
            <ChatTools
              show={filter.show}
              query={filter.query}
              onShow={(show) => onFilter({ ...filter, show })}
              onQuery={(query) => onFilter({ ...filter, query })}
            >
              <ChatProblems environmentId={environmentId} chatId={threadId}>
                {(problems, whole) => (
                  <ChatReport {...{ workId, chatId: threadId, problems, whole }} />
                )}
              </ChatProblems>
            </ChatTools>
            {work?.state === "failed" ? <Failure {...{ threadRef, workId }} onGo={goToIt} /> : null}
          </div>
        </div>
      </div>
    </CombratonScreens>
  );
}

// What stands above a step's chat on a page of its own: the choice of lines, and why the step failed.
// In our panel the panel says both.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { CallsContext, ChatFailure, ChatTools, workOfChat } from "@combraton/web";

import { useWorkRows } from "./allWork";
import { callsFor } from "./calls";
import type { ChatFilter } from "./FoundLines";
import { ChatProblems } from "./StepChat";

/** Nothing for a chat that belongs to no step. */
export function ChatPageHead({
  threadRef: { environmentId, threadId },
  filter,
  onFilter,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly filter: ChatFilter;
  readonly onFilter: (filter: ChatFilter) => void;
}) {
  const rows = useWorkRows(environmentId);
  const work = workOfChat(rows, threadId);
  if (work === null) return null;
  const goToIt = () => onFilter({ show: "problems", query: "", asked: filter.asked + 1 });
  return (
    <div className="mx-auto w-full max-w-(--chat-content-max-width)">
      <ChatTools
        show={filter.show}
        query={filter.query}
        onShow={(show) => onFilter({ ...filter, show })}
        onQuery={(query) => onFilter({ ...filter, query })}
      />
      {work.state === "failed" ? (
        <CallsContext value={callsFor(environmentId)}>
          <ChatProblems environmentId={environmentId} chatId={threadId}>
            {(problems) => (
              <div className="px-4 pb-2 empty:hidden">
                <ChatFailure
                  workId={work.workId}
                  chatId={threadId}
                  problems={problems}
                  onGo={goToIt}
                />
              </div>
            )}
          </ChatProblems>
        </CallsContext>
      ) : null}
    </div>
  );
}

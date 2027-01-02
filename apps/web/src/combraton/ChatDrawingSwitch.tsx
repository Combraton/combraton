import type { ScopedThreadRef } from "@combraton-base/contracts";
import { chatInWork, ViewSwitch } from "@combraton/web";
import { useNavigate } from "@tanstack/react-router";

import { useWorkRows } from "./allWork";
import { useOpenWork } from "./host";

export { nameWidth } from "@combraton/web";

/** The name of the work that a chat is a step of, or `null` for a chat of the person's own. */
export function useWorkName({ environmentId, threadId }: ScopedThreadRef): string | null {
  const rows = useWorkRows(environmentId);
  const workId = chatInWork(rows, threadId).step?.workId;
  return rows.find((row) => row.workId === workId)?.title ?? null;
}

/**
 * `Chat | Drawing` in a chat's header. In a step's chat neither is on: "Chat" leads to the chat
 * of the whole workflow and "Drawing" to the step. The person's own chat leads to the drawing that was begun with
 * it while that did not end, and else to one card.
 */
export function ChatDrawingSwitch({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const { step, begun } = chatInWork(useWorkRows(environmentId), threadId);
  const openWork = useOpenWork(environmentId);
  const navigate = useNavigate();
  const go = (view: "chat" | "drawing") => {
    if (step) {
      if (view === "drawing") return openWork(step.workId, { stepId: step.stepId });
      return openWork(step.workId, { page: "workflow", whole: "chat" });
    }
    if (begun) return openWork(begun.workId);
    void navigate({
      to: "/drawing/$environmentId/$chatId",
      params: { environmentId, chatId: threadId },
    });
  };
  return (
    // With large letters in a window that is not wide its words go too, as on a phone.
    <div className="shrink-0 max-md:pe-3 @max-[24rem]:[&_button>span]:sr-only">
      <ViewSwitch view={step ? null : "chat"} onChange={go} />
    </div>
  );
}

import type { ScopedThreadRef } from "@combraton-base/contracts";
import { chatInWork, ViewSwitch } from "@combraton/web";
import { useNavigate } from "@tanstack/react-router";

import { useWorkRows } from "./allWork";
import { useOpenWork } from "./host";

/**
 * `Chat | Drawing` in a chat's header. A step's chat leads to its step. The person's own chat leads
 * to the drawing that was begun with it while that did not end, and else to one card.
 */
export function ChatDrawingSwitch({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const { step, begun } = chatInWork(useWorkRows(environmentId), threadId);
  const openWork = useOpenWork(environmentId);
  const navigate = useNavigate();
  const openDrawing = () => {
    if (step) return openWork(step.workId, { stepId: step.stepId });
    if (begun) return openWork(begun.workId);
    void navigate({
      to: "/drawing/$environmentId/$chatId",
      params: { environmentId, chatId: threadId },
    });
  };
  return (
    <div className="shrink-0 ps-3 max-md:pe-3">
      <ViewSwitch view="chat" onChange={openDrawing} />
    </div>
  );
}

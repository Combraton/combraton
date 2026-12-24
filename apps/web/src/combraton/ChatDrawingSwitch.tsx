import type { ScopedThreadRef } from "@combraton-base/contracts";
import { ViewSwitch, workOfChat } from "@combraton/web";
import { useNavigate } from "@tanstack/react-router";

import { useWorkRows } from "./allWork";
import { useOpenWork } from "./host";

/** `Chat | Drawing` in a chat's header. A step's chat leads to its work, any other to one card. */
export function ChatDrawingSwitch({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const work = workOfChat(useWorkRows(environmentId), threadId);
  const openWork = useOpenWork(environmentId);
  const navigate = useNavigate();
  const openDrawing = () => {
    if (work) return openWork(work.workId, { stepId: work.stepId });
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

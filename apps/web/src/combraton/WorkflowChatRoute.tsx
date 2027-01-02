// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The address of a chat about a whole workflow, as if it were a chat of the person's own. The app's chat
// page would show there what we tell the agent, so it leads to the place where this chat is drawn.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { chatInWork, plainDrawing } from "@combraton/web";
import { Navigate } from "@tanstack/react-router";

import { SidebarInset } from "../components/ui/sidebar";
import { useWorkRows } from "./allWork";
import { searchOf } from "./workAddress";

export { isWorkflowChat } from "@combraton/drawing/workflow-chat";

const chatOfWorkflow = searchOf({ ...plainDrawing, page: "workflow", whole: "chat" });

/** Leads to the workflow of this chat, or says what it is when no work has it. */
export function WorkflowChatRoute({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const { step } = chatInWork(useWorkRows(environmentId), threadId);
  if (step === null) {
    return (
      <SidebarInset className="h-dvh">
        <p className="m-auto max-w-100 p-6 text-sm text-muted-foreground">
          This is the chat of a whole workflow. It opens here once that work is found. You can also
          open the work in the list at the side.
        </p>
      </SidebarInset>
    );
  }
  return (
    <Navigate
      replace
      to="/work/$environmentId/$workId"
      params={{ environmentId, workId: step.workId }}
      search={chatOfWorkflow}
    />
  );
}

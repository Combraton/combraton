// The chats that workflows started for their steps. The app's own messages say nothing about
// them: a workflow speaks for its run with its own notice.
import type { EnvironmentId, OrchestrationV2ThreadShell } from "@combraton-base/contracts";

import type { PlacedRow } from "./sidebarRows";

/** Whether a workflow started this chat for one of its steps. */
export function isStepChat(
  placed: () => readonly PlacedRow[],
  environmentId: EnvironmentId,
  chat: { readonly id: string; readonly createdBy: OrchestrationV2ThreadShell["createdBy"] },
): boolean {
  // A chat the person made stays theirs, also when a workflow began in it.
  if (chat.createdBy !== "system") return false;
  return placed().some(
    (one) =>
      one.environmentId === environmentId &&
      one.row.chats.some(({ chatId, stepId }) => chatId === chat.id && stepId !== null),
  );
}

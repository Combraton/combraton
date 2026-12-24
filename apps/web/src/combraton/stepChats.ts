// The chats of steps that are at work. The app's own messages say nothing about them: a workflow
// speaks for its run with its own notice.
import type { EnvironmentId, OrchestrationV2ThreadShell } from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";

import type { PlacedRow } from "./sidebarRows";

type Chat = Pick<OrchestrationV2ThreadShell, "createdBy" | "latestRunRequestedAt"> & {
  readonly id: string;
};

/**
 * Whether what happens in this chat belongs to a step of a workflow. Once the step ended and the
 * person writes there again, it is a chat like any other.
 */
export function isStepChat(
  placed: () => readonly PlacedRow[],
  environmentId: EnvironmentId,
  chat: Chat,
): boolean {
  // A chat the person made stays theirs, also when a workflow began in it.
  if (chat.createdBy !== "system") return false;
  const asked = chat.latestRunRequestedAt;
  // By when it was asked, since the step can be heard to have ended before its last answer is.
  const isOfStep = ({ state, endedAt }: PlacedRow["row"]["chats"][number]) =>
    state === "working" ||
    state === "needsYou" ||
    (!!endedAt && !!asked && DateTime.toEpochMillis(asked) <= Date.parse(endedAt));
  return placed().some(
    (one) =>
      one.environmentId === environmentId &&
      one.row.chats.some(
        (step) => step.chatId === chat.id && step.stepId !== null && isOfStep(step),
      ),
  );
}

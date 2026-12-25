// The chats of a piece of work, for the app's own parts that must not speak over the drawing.
import type { EnvironmentId, OrchestrationV2ThreadShell } from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";

import type { PlacedRow } from "./sidebarRows";

type Chat = Pick<OrchestrationV2ThreadShell, "createdBy" | "latestRunRequestedAt"> & {
  readonly id: string;
};

/**
 * Whether what happens in this chat belongs to a workflow, which speaks with its own notice: to a
 * step, or to the drawing, over which the app would else say that a chat is completed. What the
 * person asks there after the end makes it a chat like any other.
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
      one.row.chats.some((step) => step.chatId === chat.id && isOfStep(step)),
  );
}

/** Whether a chat cannot go on, because the person removed the folder it worked in. */
export const isClosedChat = (
  placed: readonly PlacedRow[],
  environmentId: EnvironmentId,
  chatId: string,
): boolean =>
  placed.some(
    (one) =>
      one.environmentId === environmentId && one.row.closedChatIds?.includes(chatId) === true,
  );

/**
 * Whether a question or a permission waits on the drawing that this chat belongs to. The answer goes
 * there: written into the chat of a step, it would reach nobody.
 */
export const drawingWaits = (
  placed: readonly PlacedRow[],
  environmentId: EnvironmentId,
  chatId: string,
): boolean =>
  placed.some(
    ({ environmentId: server, row }) =>
      server === environmentId &&
      row.requests > 0 &&
      (row.heldChatIds.includes(chatId) || row.chats.some((step) => step.chatId === chatId)),
  );

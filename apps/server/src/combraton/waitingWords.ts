// What a person has written into the queue of a chat is theirs: it counts more than all that agents say.
import type {
  OrchestrationV2Command,
  OrchestrationV2Run,
  OrchestrationV2ThreadProjection,
  RunId,
} from "@combraton-base/contracts";

import { queuedRunsInDeliveryOrder } from "../orchestration-v2/QueuedRunOrder.ts";

const kinds = [
  "queued-run.edit",
  "queued-run.cancel",
  "queued-run.reorder",
  "queued-message.promote-to-steer",
] as const;
type QueueCommand = Extract<OrchestrationV2Command, { type: (typeof kinds)[number] }>;

/** Whether a command changes the messages that wait in a chat. */
export const isQueueCommand = (command: { readonly type: string }): command is QueueCommand =>
  kinds.some((kind) => kind === command.type);

/** The messages that a command changes, moves, removes, or puts another one in front of. */
const touchedBy = (command: QueueCommand, queue: readonly OrchestrationV2Run[]) => {
  const placeOf = (runId: RunId | null) => queue.findIndex(({ id }) => id === runId);
  if (command.type === "queued-message.promote-to-steer") {
    return queue.slice(0, placeOf(command.queuedRunId) + 1);
  }
  const place = placeOf(command.runId);
  const before = command.type === "queued-run.reorder" ? placeOf(command.beforeRunId) : -1;
  return queue.slice(before === -1 ? place : Math.min(before, place), place + 1);
};

/** What an agent is told when it tries. */
export const ONLY_THE_USER =
  "Only the user can change, move, remove or overtake a message that they wrote.";

/** Whether a command, when it comes from an agent, would touch waiting words of the person. */
export const touchesWordsOfPerson = (
  command: QueueCommand,
  chat: Pick<OrchestrationV2ThreadProjection, "runs" | "messages">,
) => {
  const touched = touchedBy(command, queuedRunsInDeliveryOrder(chat));
  return chat.messages.some(
    ({ id, createdBy }) =>
      createdBy === "user" && touched.some(({ userMessageId }) => userMessageId === id),
  );
};

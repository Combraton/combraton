// The message box in the chat of a step: it belongs to a drawing, and says whom the words go to.
import type { ComposerDispatchMode } from "@combraton-base/client-runtime/state/composer-dispatch";
import type { EnvironmentId } from "@combraton-base/contracts";
import { agentNames } from "@combraton/drawing";
import { chatInWork } from "@combraton/web";

import { useAgentOf } from "./agents";
import { useWorkRows } from "./allWork";

/** Whether this chat is that of a step, or of the agent that drew. A new chat has no id yet. */
export const useIsStepChat = (
  environmentId: EnvironmentId | null,
  chatId: string | null,
): boolean => chatInWork(useWorkRows(environmentId), chatId ?? "").step !== null;

/**
 * What the empty message box of a step's chat asks for, or `null` where the app's own words stay. It
 * says "Steer" only while Send reaches the agent at its work, and not where the words wait.
 */
export function useStepWords({
  environmentId,
  chatId,
  chosen,
  atWork,
  send,
}: {
  readonly environmentId: EnvironmentId;
  readonly chatId: string | null;
  /** The set-up agent that the box shows. */
  readonly chosen: string;
  /** The one that this chat had until now. */
  readonly atWork: string | undefined;
  /** What Send would do now. "auto" is a chat at rest. */
  readonly send: ComposerDispatchMode;
}): string | null {
  const isStep = useIsStepChat(environmentId, chatId);
  const agent = useAgentOf(environmentId, chosen);
  // With another one chosen while this one works, nobody can say whom the words reach.
  if (!isStep || agent === null || (send !== "auto" && chosen !== atWork)) return null;
  return `${send === "steer" ? "Steer" : "Write to"} ${agentNames[agent]}`;
}

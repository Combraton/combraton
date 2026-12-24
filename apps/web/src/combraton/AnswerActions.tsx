import type { ScopedThreadRef } from "@combraton-base/contracts";

/** Our buttons under an agent's answer in a chat, after the app's own. There are none yet. */
export function AnswerActions(_props: {
  readonly threadRef: ScopedThreadRef;
  readonly messageId: string;
  /** The whole answer, as the agent wrote it. */
  readonly text: string;
}) {
  return null;
}

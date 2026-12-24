import {
  resolveThreadListStatus,
  type ThreadListStatusInput,
} from "@combraton-base/client-runtime/state/thread-status";
import type { StepState } from "@combraton/drawing/views";

/** What a normal chat does, in the words of a step, and whether that may be old. */
export interface ChatState {
  readonly state: StepState;
  readonly connectionLost: boolean;
}

/** Without a connection a chat keeps its last state, so a finished one is not "working" again. */
export function chatState(chat: ThreadListStatusInput): ChatState {
  const now = resolveThreadListStatus(chat);
  const connectionLost = now === "offline" || now === "reconnecting";
  switch (resolveThreadListStatus({ ...chat, connectionPhase: "connected" })) {
    case "approval":
    case "input":
    case "action":
    case "request":
      return { state: "needsYou", connectionLost };
    case "failed":
    case "limited":
      return { state: "failed", connectionLost };
    case "preparing":
    case "working":
    case "waiting":
      return { state: "working", connectionLost };
    default:
      return { state: "done", connectionLost };
  }
}

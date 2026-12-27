import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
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

/** What the app must know of a chat to say what it does. */
export type ChatStateInput = ThreadListStatusInput &
  Pick<EnvironmentThreadShell, "latestRun" | "latestUserMessageAt" | "visibleItemCount">;

// No turn and no message shows in it. A chat that was forked from another one shows the messages of that one.
const isEmpty = ({ latestRun, visibleItemCount }: ChatStateInput) =>
  latestRun === null && visibleItemCount === 0;

// Its last turn ended before the agent was done, also when the person took the turn back.
const isStopped = ({ runtime }: ThreadListStatusInput) =>
  runtime?.status === "interrupted" ||
  runtime?.status === "cancelled" ||
  runtime?.status === "rolled_back";

/** Without a connection a chat keeps its last state, so a finished one is not "working" again. */
export function chatState(chat: ChatStateInput): ChatState {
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
      // A message that was written and still does not show was held when the server started again.
      if (isEmpty(chat)) {
        return { state: chat.latestUserMessageAt === null ? "waiting" : "stopped", connectionLost };
      }
      return { state: isStopped(chat) ? "stopped" : "done", connectionLost };
  }
}

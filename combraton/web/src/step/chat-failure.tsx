import type { ChatProblem } from "../host.ts";
import { useWork } from "../use-work.ts";
import { Failure } from "./failure.tsx";

/** Why the step failed that is done in this chat, for the page of the chat alone. */
export function ChatFailure({
  workId,
  chatId,
  problems,
  onGo,
}: {
  readonly workId: string;
  readonly chatId: string;
  readonly problems: readonly ChatProblem[];
  /** Shows the lines of the chat that went wrong. */
  readonly onGo: () => void;
}) {
  const steps = useWork(workId).state?.runs.flatMap((run) => run.steps) ?? [];
  const view = steps.find((step) => step.chatId === chatId);
  return view ? <Failure view={view} problems={problems} onGo={onGo} /> : null;
}

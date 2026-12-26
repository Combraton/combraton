import { agentNames } from "@combraton/drawing";

import type { ChatProblem } from "../host.ts";
import { placeOfChat } from "../log/log-steps.ts";
import { useWork } from "../use-work.ts";
import { Report } from "./status.tsx";

/**
 * "Copy for debugging" on the page of a step's chat, the same as in the panel of the step. Nothing
 * for the chat of an earlier try, because the report would tell of the newest one.
 */
export function ChatReport({
  workId,
  chatId,
  ...said
}: {
  readonly workId: string;
  readonly chatId: string;
  readonly problems: readonly ChatProblem[];
  /** Whether all of the chat is loaded. */
  readonly whole: boolean;
}) {
  const work = useWork(workId).state;
  const place = work && placeOfChat(work, chatId);
  const view = place?.run.steps.find(({ stepId }) => stepId === place.stepId);
  if (!work || !place || !view) return null;
  const { run, stepId } = place;
  const step = run.workflow.steps.find(({ id }) => id === stepId);
  const who = step && "agent" in step ? agentNames[step.agent] : null;
  return <Report key={`${run.runId} ${stepId}`} {...{ work, run, view, step, who }} {...said} />;
}

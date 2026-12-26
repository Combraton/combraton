// The box around upstream's message box, and the words that it and its Send button show with Workflow.
import { createContext, type ReactNode, use } from "react";

import type { WorkflowStart } from "./WorkflowStart";

export { StartHead } from "@combraton/web";

const SendWords = createContext<string | null>(null);

/** What Send says when it draws a workflow. `null` in a normal chat, where it is upstream's round button. */
export const useSendWords = (): string | null => use(SendWords);

/** What the empty message box asks for. `null` in a normal chat, where upstream says it. */
export const useGoalWords = (): string | null =>
  useSendWords() === null ? null : "What do you want to build? What must not break?";

/** Hides what has no part in a workflow, and the whole box while a template asks its questions. */
export function WorkflowFrame({
  start: { boxClass, hidesBox, send },
  children,
}: {
  readonly start: WorkflowStart;
  readonly children: ReactNode;
}) {
  return (
    <SendWords value={send === null ? null : "Draw the workflow"}>
      <div className={boxClass} hidden={hidesBox}>
        {children}
      </div>
    </SendWords>
  );
}

import type { RunView, WorkView } from "@combraton/drawing/views";
import { createContext, use } from "react";

import { StepMark } from "../parts/step-mark.tsx";
import { WholeName } from "../parts/whole-name.tsx";
import { pathWhereBoth } from "./log-steps.ts";

/** The run whose log is shown, and the way to a step of it. */
export const LoggedRunContext = createContext<{
  readonly work: WorkView;
  readonly run: RunView;
  readonly onOpen: (stepId: string) => void;
} | null>(null);

/** The sign and the name of a step, which lead to its chat, or to its place in the drawing. */
export function Who({ stepId }: { readonly stepId: string | null }) {
  const log = use(LoggedRunContext);
  const step = log?.run.workflow.steps.find(({ id }) => id === stepId);
  if (log === null || step === undefined) return <span />;
  const hasChat = log.run.steps.some((one) => one.stepId === step.id && one.chatId !== null);
  // The row above the log shows the path. Read on its own, a name must say it too.
  const path = pathWhereBoth(log.work, log.run, step.id);
  const leads = `${path === null ? "" : `${path}. `}${hasChat ? "Open its chat" : "Show it in the drawing"}`;
  return (
    <WholeName name={`${step.name}. ${leads}`}>
      <button
        type="button"
        onClick={() => log.onOpen(step.id)}
        className="flex min-h-6.5 min-w-0 cursor-pointer items-center gap-1.5 rounded-md text-start text-xs text-soft outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} />
        <span className="truncate">{step.name}</span>
        <span className="sr-only">. {leads}</span>
      </button>
    </WholeName>
  );
}

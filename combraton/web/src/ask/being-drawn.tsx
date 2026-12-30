// What stands in the chat of a whole workflow while an agent makes its first drawing: what the person asked
// for, who draws since when, and what that agent has looked at so far.
import { agentNames } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { Turning } from "../bars/turning.tsx";
import { useHost } from "../host.ts";
import { AgentMark } from "../parts/agent-mark.tsx";
import { useNow } from "../parts/use-now.ts";
import { PersonWords } from "./ask-lines.tsx";
import { lookedWords } from "./looked-words.ts";
import { timeOf } from "./time.ts";

const small = "text-[0.8125rem] leading-4.5 text-muted-foreground";

/** Whether an agent makes the first drawing of this work now. */
export const isBeingDrawn = (work: WorkView, run: RunView | null): boolean =>
  run === null && work.state === "drawing" && work.workflow === null;

/** Who draws, and what it did so far. Nothing once the drawing is there. */
export function BeingDrawn({
  work,
  run,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
}) {
  const { WorkflowChat } = useHost();
  const { goal, drawnBy } = work;
  const isAtWork = isBeingDrawn(work, run);
  const now = useNow(isAtWork, 60_000);
  if (!isAtWork || drawnBy === null) return null;
  const { agent, chatId, startedAt } = drawnBy;
  return (
    <div className="flex flex-col gap-4">
      {goal.trim() === "" ? null : <PersonWords text={goal} />}
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-x-1.75 text-xs text-muted-foreground">
          <AgentMark agent={agent} named />
          <span className="text-[0.8125rem] font-semibold text-foreground">
            {agentNames[agent]}
          </span>
          <span>draws for you, since {timeOf(startedAt, now)}</span>
        </p>
        <WorkflowChat chatId={chatId}>
          {(chat) => {
            const looked = lookedWords(chat?.looksAt ?? [], () => undefined);
            return looked === null ? null : <p className={small}>{looked}</p>;
          }}
        </WorkflowChat>
        <div className="flex flex-wrap items-center gap-2 text-[0.8125rem] font-semibold text-info-foreground">
          <Turning />
          <p role="status">Drawing the workflow</p>
        </div>
      </div>
      <p className={small}>
        You can ask already. The agent that answers sees the drawing once it is done.
      </p>
    </div>
  );
}

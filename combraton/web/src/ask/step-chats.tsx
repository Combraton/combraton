// The way from the page of the whole workflow to the chat of each of its agents.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { ChevronRightIcon } from "lucide-react";

import { useHost } from "../host.ts";
import { StateWord, stepLook } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { shownRun, stepName } from "../work/reading.ts";

const row =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-input bg-card px-3 py-2 text-start text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

// The agents of a run that have begun. Only an agent has a chat.
const begunIn = (run: RunView | null) =>
  (run?.steps ?? []).flatMap((view) => {
    const step = run?.workflow.steps.find(({ id }) => id === view.stepId);
    const { chatId } = view;
    return step && "agent" in step && chatId !== null ? [{ view, step, chatId }] : [];
  });

/** The chats of the agents, folded. What is written in one of them goes to that agent alone. */
export function StepChats({
  work,
  runId,
}: {
  readonly work: WorkView;
  readonly runId: string | null;
}) {
  const { openChat } = useHost();
  const run = shownRun(work, runId);
  const begun = begunIn(run);
  const from = work.startedFromChat;
  const isListed = begun.some(({ chatId }) => chatId === from?.chatId);
  const count = begun.length + (from && !isListed ? 1 : 0);
  if (count === 0) return null;
  return (
    <details className="group border-b px-5 py-2.5 text-sm">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-[0.8125rem] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
        The chats of its steps ({count})
      </summary>
      <p className="pt-2 pb-2 text-[0.8125rem] text-muted-foreground">
        Each agent has a chat of its own. What you write there goes to that agent alone.
      </p>
      <ul className="flex flex-col gap-1.5">
        {from && !isListed ? (
          <li>
            <button type="button" className={row} onClick={() => openChat(from.chatId)}>
              Your chat, in which it began
            </button>
          </li>
        ) : null}
        {begun.map(({ view, step, chatId }) => (
          <li key={step.id}>
            <button type="button" className={row} onClick={() => openChat(chatId)}>
              <StepMark agent={step.agent} kind={step.kind} />
              <span className="min-w-0 flex-1 wrap-anywhere">
                {stepName(run?.workflow ?? null, step.id)}
              </span>
              <StateWord {...stepLook(view)} />
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

import type { StepView } from "@combraton/drawing/views";
import { useState } from "react";

import { type ChatProblem, type ChatShow, useHost } from "../host.ts";
import { Choice } from "../parts/choice.tsx";
import { Changes, Given, useStepDetails, Waiting } from "./details.tsx";
import { RoundPicker } from "./rounds.tsx";

/** Which part of an agent's step the person is looking at. */
export interface Looking {
  readonly tab: "chat" | "changes" | "given";
  readonly show: ChatShow;
}

/** Where a panel opens: the whole chat. */
export const theWholeChat: Looking = { tab: "chat", show: "everything" };

const tabs = [
  { value: "chat", label: "Chat" },
  { value: "changes", label: "Changes" },
  { value: "given", label: "Given" },
] as const;

const shows = [
  { value: "everything", label: "Everything" },
  { value: "problems", label: "Problems" },
  { value: "messages", label: "Messages only" },
] as const;

/** The part below keeps a height at which it can be used, however much stands above it. */
export const bodyLook = "flex min-h-48 flex-1 flex-col gap-3 overflow-auto p-3";

const over: readonly StepView["state"][] = ["done", "failed", "stopped"];

// What the person can do with the chat they see, in one quiet line.
function ChatNote({
  who,
  show,
  ended,
}: {
  readonly who: string;
  readonly show: ChatShow;
  readonly ended: boolean;
}) {
  const words =
    show !== "everything"
      ? `To write to ${who}, choose Everything.`
      : ended
        ? `You can ask ${who} about this. It does not change the result of the step.`
        : null;
  return words === null ? null : (
    <p className="shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground">{words}</p>
  );
}

/** The chat of a step, the app's own, with the choice of which lines of it to see. */
export function ChatTab({
  chatId,
  who,
  ended,
  show,
  problems,
  onShow,
}: {
  readonly chatId: string;
  readonly who: string;
  /** Its step is over, so writing to the agent changes no result any more. */
  readonly ended: boolean;
  readonly show: ChatShow;
  readonly problems: readonly ChatProblem[];
  readonly onShow: (show: ChatShow) => void;
}) {
  const { StepChat } = useHost();
  return (
    <>
      <div className="flex shrink-0 border-t px-3 py-1.5">
        <Choice label="Which lines of the chat" options={shows} value={show} onChange={onShow} />
      </div>
      <div className="flex min-h-48 flex-1 flex-col">
        {show === "problems" && problems.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">Nothing went wrong in this chat.</p>
        ) : (
          <StepChat key={`${chatId} ${show}`} chatId={chatId} show={show} />
        )}
      </div>
      <ChatNote who={who} show={show} ended={ended} />
    </>
  );
}

// What the step changed, or what it was given, in the round the person picked.
function Recorded({
  runId,
  view,
  tab,
}: {
  readonly runId: string;
  readonly view: StepView;
  readonly tab: "changes" | "given";
}) {
  const [round, setRound] = useState<number | null>(null);
  // Asked again when the changes are opened: a working agent has changed more since.
  const news = `${view.round} ${view.state} ${tab}`;
  const answered = useStepDetails(runId, view.stepId, news, round);
  const details = answered.value;
  return (
    <div className={`${bodyLook} border-t`}>
      <RoundPicker rounds={view.round} chosen={round} onChoose={setRound} />
      {details === null ? (
        <Waiting answered={answered} />
      ) : tab === "changes" ? (
        <Changes files={details.changedFiles} />
      ) : (
        <Given details={details} />
      )}
    </div>
  );
}

/** An agent's step: its own chat, what it changed and what it was given. */
export function AgentBody({
  runId,
  view,
  who,
  problems,
  looking,
  onLook,
}: {
  readonly runId: string;
  readonly view: StepView;
  readonly who: string;
  readonly problems: readonly ChatProblem[];
  readonly looking: Looking;
  readonly onLook: (looking: Looking) => void;
}) {
  const { chatId, state } = view;
  const tab = chatId === null && looking.tab === "chat" ? "given" : looking.tab;
  return (
    <>
      <div className="flex px-3 pb-2">
        <Choice
          label="What to see of this step"
          options={chatId === null ? tabs.slice(1) : tabs}
          value={tab}
          onChange={(next) => onLook({ ...looking, tab: next })}
        />
      </div>
      {tab !== "chat" ? (
        <Recorded runId={runId} view={view} tab={tab} />
      ) : chatId === null ? null : (
        <ChatTab
          chatId={chatId}
          who={who}
          ended={over.includes(state)}
          show={looking.show}
          problems={problems}
          onShow={(show) => onLook({ tab: "chat", show })}
        />
      )}
    </>
  );
}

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
  /** How often the person asked to be taken to the last thing that failed. */
  readonly asked: number;
  /** They have just asked, and nothing else has been chosen since. */
  readonly go: boolean;
}

/** Where a panel opens: the whole chat. */
export const theWholeChat: Looking = { tab: "chat", show: "everything", asked: 0, go: false };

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

// The chat opens at its end, where the last thing that failed stands.
const goThere = (chat: HTMLElement | null) => {
  chat?.scrollIntoView({ block: "nearest" });
  chat?.focus();
};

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

interface ChatLinesProps {
  readonly chatId: string;
  readonly show: ChatShow;
  readonly asked: number;
  readonly go: boolean;
  readonly whole: boolean;
  /** There is no line of the kind that was asked for among those that are loaded. */
  readonly none: boolean;
}

// The chat itself. It is drawn anew for each time the person asks, so that it opens at its end.
function ChatLines({ chatId, show, asked, go, whole, none }: ChatLinesProps) {
  const { StepChat } = useHost();
  const where = whole ? "this chat" : "the part that is loaded";
  return (
    <div
      key={asked}
      ref={go ? goThere : undefined}
      tabIndex={go ? -1 : undefined}
      aria-label={go ? "The chat of this step" : undefined}
      role={go ? "group" : undefined}
      className="flex min-h-48 flex-1 flex-col outline-none"
    >
      {none ? (
        <p className="p-3 text-sm text-muted-foreground">Nothing went wrong in {where}.</p>
      ) : null}
      {/* With more to load, the chat stays: it is where the rest is asked for. */}
      {none && whole ? null : (
        <StepChat key={`${chatId} ${show}`} chatId={chatId} show={show} asked={asked} />
      )}
    </div>
  );
}

/** The chat of a step, the app's own, with the choice of which lines of it to see. */
export function ChatTab({
  chatId,
  who,
  ended,
  show,
  problems,
  whole,
  asked = 0,
  go = false,
  onShow,
}: {
  readonly chatId: string;
  readonly who: string;
  /** Its step is over, so writing to the agent changes no result any more. */
  readonly ended: boolean;
  readonly show: ChatShow;
  readonly problems: readonly ChatProblem[];
  /** All of the chat is loaded, so what is said about it is about all of it. */
  readonly whole: boolean;
  readonly asked?: number;
  readonly go?: boolean;
  readonly onShow: (show: ChatShow) => void;
}) {
  const none = show === "problems" && problems.length === 0;
  return (
    <>
      <div className="flex shrink-0 border-t px-3 py-1.5">
        <Choice label="Which lines of the chat" options={shows} value={show} onChange={onShow} />
      </div>
      <ChatLines {...{ chatId, show, asked, go, whole }} none={none} />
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
        <Changes files={details.changedFiles} earlier={round !== null} />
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
  whole,
  looking,
  onLook,
}: {
  readonly runId: string;
  readonly view: StepView;
  readonly who: string;
  readonly problems: readonly ChatProblem[];
  readonly whole: boolean;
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
          onChange={(next) => onLook({ ...looking, tab: next, go: false })}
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
          whole={whole}
          asked={looking.asked}
          go={looking.go}
          onShow={(show) => onLook({ ...looking, tab: "chat", show, go: false })}
        />
      )}
    </>
  );
}

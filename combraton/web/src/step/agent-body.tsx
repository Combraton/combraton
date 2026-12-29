import type { StepDetails, StepView } from "@combraton/drawing/views";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { type ChatShow, useHost } from "../host.ts";
import type { LineCommentsProps } from "../line-comments.ts";
import { chatBeside } from "../keys/words.ts";
import { breakButtons } from "../parts/button.tsx";
import { ChatTools } from "./chat-tools.tsx";
import { ChangesTab, useStepDetails, Waiting } from "./details.tsx";
import { OpenChanged } from "./open-changed.tsx";
import { RoundPicker } from "./rounds.tsx";
import { pictureOfStep } from "./step-picture.tsx";
import { Tabs } from "./tabs.tsx";

/** Which part of an agent's step the person is looking at. */
export interface Looking {
  readonly tab: "chat" | "changes" | "given";
  readonly show: ChatShow;
  /** What they search for in the chat. */
  readonly query: string;
  /** How often the person asked to be taken to the last thing that failed. */
  readonly asked: number;
  /** They have just asked, and nothing else has been chosen since. */
  readonly go: boolean;
}

/** Where a panel opens: the whole chat. */
export const theWholeChat: Looking = {
  tab: "chat",
  show: "everything",
  query: "",
  asked: 0,
  go: false,
};

/** Where a panel opens from a line about what a step changed. */
export const theChanges: Looking = { ...theWholeChat, tab: "changes" };

/** The last thing that failed in the chat, after the person asked for it. */
export const atTheFailure = ({ asked }: Looking): Looking => ({
  tab: "chat",
  show: "problems",
  query: "",
  asked: asked + 1,
  go: true,
});

/** The part below keeps a height at which it can be used, however much stands above it. */
export const bodyLook = "flex min-h-48 flex-1 flex-col gap-3 overflow-auto px-4 pt-3.5 pb-5";

const over: readonly StepView["state"][] = ["done", "failed", "stopped"];

// How many files a step has changed, once it is over. A working agent changes more all the time.
function ChangedFiles({ runId, view }: { readonly runId: string; readonly view: StepView }) {
  const news = `${view.round} ${view.state}`;
  const count = useStepDetails(runId, view.stepId, news, null).value?.changedFiles.length ?? 0;
  if (count === 0) return null;
  return <span className="text-xs font-medium text-muted-foreground tabular-nums">{count}</span>;
}

/** The parts of an agent's step: its chat, what it changed and what it was given. */
export function StepTabs({
  runId,
  view,
  looking,
  onLook,
}: {
  readonly runId: string;
  readonly view: StepView;
  readonly looking: Looking;
  readonly onLook: (looking: Looking) => void;
}) {
  const count = isOver(view) ? <ChangedFiles runId={runId} view={view} /> : null;
  const tabs = [
    { value: "chat", label: "Chat" },
    { value: "changes", label: "Changes", count },
    { value: "given", label: "Given" },
  ] as const;
  return (
    <Tabs
      label="What to see of this step"
      tabs={view.chatId === null ? tabs.slice(1) : tabs}
      value={openTab(view, looking)}
      onChange={(tab) => onLook({ ...looking, tab, go: false })}
    />
  );
}

/** The part that is open. A step without a chat opens on what it was given. */
export const openTab = ({ chatId }: StepView, { tab }: Looking): Looking["tab"] =>
  chatId === null && tab === "chat" ? "given" : tab;

// What the person can do with the chat they see, in one quiet line.
function ChatNote({
  who,
  ended,
  folderRemoved,
}: {
  readonly who: string;
  readonly ended: boolean;
  readonly folderRemoved: boolean;
}) {
  const words = folderRemoved
    ? `You removed the folder that ${who} worked in, so this chat cannot go on.`
    : ended
      ? `You can ask ${who} about this. It does not change the result of the step.`
      : null;
  return words === null ? null : (
    <p className="shrink-0 border-t px-4 py-1.5 text-xs text-muted-foreground">{words}</p>
  );
}

// The chat itself. It takes the keyboard each time the person asks for the last thing that failed.
function ChatLines({
  chatId,
  stepOfRun,
  looking: { show, query, asked, go },
  askedAbove,
  readOnly,
}: {
  readonly chatId: string;
  readonly stepOfRun: string | null;
  readonly looking: Looking;
  readonly askedAbove: readonly string[];
  readonly readOnly: boolean;
}) {
  const { StepChat, typeIntoChat } = useHost();
  const lines = useRef<HTMLDivElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    if (!go || shown.current === asked) return;
    shown.current = asked;
    lines.current?.scrollIntoView({ block: "nearest" });
    lines.current?.focus();
  }, [go, asked]);
  return (
    <div
      ref={lines}
      // So a click on its words gives it the keyboard, and what is typed then goes into its message box.
      tabIndex={-1}
      {...chatBeside}
      onKeyDown={({ nativeEvent, currentTarget }) => typeIntoChat(nativeEvent, currentTarget)}
      aria-label={go ? "The chat of this step" : undefined}
      role={go ? "group" : undefined}
      className="flex min-h-48 flex-1 flex-col border-t outline-none [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:h-[80cqh] [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:flex-none"
    >
      <StepChat
        key={chatId}
        {...{ chatId, show, query, asked, askedAbove, readOnly }}
        step={stepOfRun}
      />
    </div>
  );
}

/** The chat of a step, the app's own, with the choice of which lines of it to see. */
export function ChatTab({
  chatId,
  stepOfRun = null,
  who,
  ended,
  looking,
  askedAbove = [],
  folderRemoved = false,
  copy,
  failure,
  onLook,
}: {
  readonly chatId: string;
  /** From `stepInRun`, for a step that has its chat in this run. */
  readonly stepOfRun?: string | null;
  readonly who: string;
  /** Its step is over, so writing to the agent changes no result any more. */
  readonly ended: boolean;
  readonly looking: Looking;
  /** The requests of the step that have their buttons above. */
  readonly askedAbove?: readonly string[];
  /** The folder that the agent worked in is gone, so the chat is only to read. */
  readonly folderRemoved?: boolean;
  /** The button that copies a report. */
  readonly copy?: ReactNode;
  /** What went wrong. */
  readonly failure?: ReactNode;
  readonly onLook: (looking: Looking) => void;
}) {
  const { show, query } = looking;
  return (
    <>
      <ChatTools
        show={show}
        query={query}
        onShow={(next) => onLook({ ...looking, show: next, go: false })}
        onQuery={(next) => onLook({ ...looking, query: next, go: false })}
      >
        {copy}
      </ChatTools>
      <div className="shrink-0 px-4 pb-2 empty:hidden">{failure}</div>
      <ChatLines {...{ chatId, stepOfRun, looking, askedAbove }} readOnly={folderRemoved} />
      <ChatNote {...{ who, ended, folderRemoved }} />
    </>
  );
}

/** Names a step in its run, or `null` when it was taken over from the first path with its chat. */
export const stepInRun = (runId: string, { stepId, reused }: StepView): string | null =>
  reused ? null : `${runId}:${stepId}`;

interface RecordedProps {
  readonly runId: string;
  readonly view: StepView;
  readonly tab: "changes" | "given";
  /** The one of the run. It grows when an agent may have written a file. */
  readonly filesNews?: number | undefined;
  /** Whether the files are still in a folder. */
  readonly canOpen: boolean;
  /** Nothing can be said to an agent whose folder is gone. */
  readonly comments: Pick<LineCommentsProps, "canSend" | "onChat">;
  /** The tab "Given", for these details. They can be of an earlier round. */
  readonly given: (details: StepDetails, isLatest: boolean) => ReactNode;
  /** The button that copies a report. */
  readonly copy?: ReactNode;
  /** What went wrong. */
  readonly failure?: ReactNode;
}

/** What the step changed, or what it was given, in the round the person picked. */
export function Recorded({
  runId,
  view,
  tab,
  filesNews,
  canOpen,
  comments,
  given,
  copy,
  failure,
}: RecordedProps) {
  const [round, setRound] = useState<number | null>(null);
  // Asked again when the changes are opened, and then as often as a working agent may have written.
  const isLive = tab === "changes" && view.state === "working" && round === null;
  const news = `${view.round} ${view.state} ${tab} ${isLive ? filesNews : ""}`;
  const answered = useStepDetails(runId, view.stepId, news, round);
  const details = answered.value;
  const [chatId, step] = [view.chatId, stepInRun(runId, view)];
  return (
    <div className={bodyLook}>
      {failure}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        <RoundPicker rounds={view.round} chosen={round} onChoose={setRound} />
        <div className={`ms-auto max-w-full empty:hidden ${breakButtons}`}>{copy}</div>
      </div>
      {tab === "changes" ? (
        <ChangesTab
          answered={answered}
          round={round ?? view.round}
          earlier={round !== null}
          isWorking={view.state === "working"}
          // A step taken over from the first path has its chat there.
          comments={step === null || chatId === null ? null : { chatId, step, ...comments }}
          renderOpen={canOpen ? (file) => <OpenChanged {...{ runId, file }} /> : undefined}
          renderPicture={pictureOfStep({ runId, stepId: view.stepId, news })}
        />
      ) : details === null ? (
        <Waiting answered={answered} />
      ) : (
        given(details, round === null)
      )}
    </div>
  );
}

/** Whether a step is over, so that nothing said to its agent changes its result. */
export const isOver = ({ state }: StepView): boolean => over.includes(state);

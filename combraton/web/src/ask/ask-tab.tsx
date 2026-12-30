// The tab "Chat" of the whole workflow: one agent answers about all of its steps.
import { agentNames } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Turning } from "../bars/turning.tsx";
import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { useHost } from "../host.ts";
import { ProposalBox } from "../mending/proposal-box.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { duration } from "../step/times.ts";
import { useSend } from "../use-send.ts";
import { type AskChat, isEmptyChat, isInChat } from "./ask-chat.ts";
import { AskLines, PersonWords, type ProposedLine, runLinesOf } from "./ask-lines.tsx";
import { StillWaits } from "./ask-notices.tsx";
import { type AtTheEnd, atTheEnd } from "./at-the-end.ts";
import { useBox } from "./box-store.ts";
import { FirstPage } from "./first-page.tsx";
import { goToBox } from "./go-to-box.ts";
import { StepsContext, useSteps } from "./step-names.tsx";
import { useIsArchived } from "./use-is-archived.ts";

// More lines than this are drawn only when somebody asks for them: a long chat has to open at once.
const atOnce = 40;

function Answering({ since, by, stop }: { since: string } & Pick<AskChat, "by" | "stop">) {
  const now = useNow();
  const { off, problem, send } = useSend();
  const past = now - Date.parse(since);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
        <Turning />
        <p role="status">{by === null ? "It" : agentNames[by.agent]} looks for the answer</p>
        {past > 0 ? <span aria-hidden>{duration(past)}</span> : null}
        <Button size="small" disabled={off} onClick={() => void send(stop)}>
          <SquareIcon aria-hidden />
          Stop the answer
        </Button>
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
    </div>
  );
}

/** Brings older lines into sight: first those that the page has, and then those of the server. */
function useOlder(chat: AskChat, end: AtTheEnd) {
  const [shown, setShown] = useState(atOnce);
  const { lines, earlier } = chat;
  const isCut = lines.length > shown;
  return {
    lines: isCut ? lines.slice(-shown) : lines,
    isLoading: earlier?.isLoading === true,
    more:
      isCut || earlier !== null
        ? () => {
            end.keep();
            setShown(shown + atOnce);
            if (!isCut) earlier?.load();
          }
        : null,
  };
}

const proposedIn = (work: WorkView, end: AtTheEnd): ProposedLine | null =>
  work.proposal === undefined
    ? null
    : {
        key: "proposal",
        at: work.proposal.madeAt,
        box: <ProposalBox work={work} onSay={goToBox} onShown={end.fromStart} />,
      };

function Lines({
  chat,
  work,
  run,
}: { readonly chat: AskChat } & Pick<WholeTabProps, "work" | "run">) {
  const [end] = useState(atTheEnd);
  const { lines, more, isLoading } = useOlder(chat, end);
  const { sent } = useBox(work.workId);
  const isOnItsWay = sent !== null && !isInChat(chat.lines, sent.questionId);
  // The person's own words lead to the end again, wherever they had scrolled to.
  useEffect(() => {
    if (sent !== null) end.toEnd();
  }, [sent, end]);
  const [first] = lines;
  // What the run did before the first line here has no place between these lines.
  const isAfterFirst = ({ at }: { readonly at: string }) =>
    more === null || (first !== undefined && Date.parse(at) >= Date.parse(first.at));
  return (
    <div ref={end.ref} className="flex flex-col gap-5 px-5 py-4.5">
      {more === null ? null : (
        <Button size="small" className="self-center" disabled={isLoading} onClick={more}>
          {isLoading ? "Loading" : "Show what was said before"}
        </Button>
      )}
      <AskLines
        lines={lines}
        ofRun={runLinesOf(run).filter(isAfterFirst)}
        proposed={proposedIn(work, end)}
        newest={isOnItsWay ? null : <StillWaits work={work} run={run} />}
      />
      {isOnItsWay ? (
        <PersonWords text={sent.text}>
          <StillWaits work={work} run={run} />
        </PersonWords>
      ) : null}
      {chat.answersSince === null ? null : (
        // Each answer has a Stop of its own: the one that was pressed stays off.
        <Answering
          key={chat.answersSince}
          since={chat.answersSince}
          by={chat.by}
          stop={chat.stop}
        />
      )}
    </div>
  );
}

// While the first words are on their way there is no chat yet, and they stand there all the same.
const notBegun: AskChat = {
  isLoaded: true,
  isUpToDate: true,
  hasFailed: false,
  lines: [],
  earlier: null,
  by: null,
  answersSince: null,
  stop: () => Promise.resolve(),
};

function Inside({
  chat,
  work,
  run,
}: { readonly chat: AskChat | null; readonly run: RunView | null } & Pick<WholeTabProps, "work">) {
  const { sent } = useBox(work.workId);
  const isArchived = useIsArchived(work);
  if (chat?.isLoaded === false) {
    return (
      <p role="status" className="px-5 py-4.5 text-sm text-muted-foreground">
        Loading the chat…
      </p>
    );
  }
  // A chat that was deleted is empty again, and its last words are not on their way any more. What it
  // proposed still waits for the person.
  const isEmpty = isEmptyChat(chat) && (sent === null || sent.after !== null);
  if (isEmpty && work.proposal === undefined) {
    // Nobody answers in the archive, and the foot says so.
    return isArchived ? null : <FirstPage work={work} run={run} />;
  }
  return <Lines chat={chat ?? notBegun} work={work} run={run} />;
}

/** What the tab shows over the box: the chat, or what one can ask before it begins. */
export function AskTab({ work, run, onPlace }: WholeTabProps) {
  const { WorkflowChat } = useHost();
  const steps = useSteps(work, run, onPlace);
  return (
    <StepsContext value={steps}>
      <WorkflowChat chatId={work.workflowChatId ?? null}>
        {(chat) => <Inside chat={chat} work={work} run={run} />}
      </WorkflowChat>
    </StepsContext>
  );
}

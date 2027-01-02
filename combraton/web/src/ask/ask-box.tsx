// The box in which the person writes to the whole workflow. It stands below the chat and says whom it is for.
import type { AgentId } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import { ArrowUpIcon, ShieldCheckIcon } from "lucide-react";
import type { KeyboardEvent } from "react";

import { useCalls } from "../calls.ts";
import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { useHost } from "../host.ts";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { stepsOfNow } from "../work/reading.ts";
import { firstAnswerer, NotReadNote, UnsureNote, useArrivals } from "./after-loss.tsx";
import { type AskChat, newestOfPerson } from "./ask-chat.ts";
import { NotReadyNotice, WaitsNotice } from "./ask-notices.tsx";
import { chooseAnswerer, type Chosen, sendBox, useBox, writeInBox } from "./box-store.ts";
import { askField } from "./go-to-box.ts";
import { useIsArchived } from "./use-is-archived.ts";
import { answerersOf, whoAnswers, WhoAnswers } from "./who-answers.tsx";

/** Whether this key sends, as the person has set it for every message box of the app. */
function useSends() {
  const [caps = ["Enter"]] = useHost().keys.ofApp.send;
  return ({ key, shiftKey, metaKey, ctrlKey, nativeEvent }: KeyboardEvent) =>
    key === "Enter" &&
    !shiftKey &&
    // An Enter that ends a word of Japanese or Chinese belongs to the word. Safari sends it after the
    // end of the word, and only its number 229 still tells.
    !nativeEvent.isComposing &&
    nativeEvent.keyCode !== 229 &&
    (caps.length > 1 ? metaKey || ctrlKey : true);
}

/** Whom these words are for. It never goes away, so nobody mixes this box up with that of a step. */
const ToTheWhole = () => (
  <p id="ask-to" className="flex items-center gap-1.5 text-[0.8125rem] leading-4.5">
    <span className="text-muted-foreground">To</span>
    <span
      aria-hidden
      className="inline-flex size-4 items-center justify-center rounded-sm bg-foreground text-card"
    >
      <DrawingIcon className="size-2.5" />
    </span>
    <span className="font-semibold">the whole workflow</span>
  </p>
);

function Field({ workId, onSend }: { readonly workId: string; readonly onSend: () => void }) {
  const { words, isSending } = useBox(workId);
  const sends = useSends();
  return (
    <textarea
      {...askField}
      aria-labelledby="ask-to"
      rows={1}
      value={words}
      readOnly={isSending}
      placeholder="Ask, or say what should change"
      onChange={({ target }) => writeInBox(workId, target.value)}
      onKeyDown={(event) => {
        if (!sends(event)) return;
        event.preventDefault();
        onSend();
      }}
      className="field-sizing-content max-h-[30dvh] min-h-6 w-full resize-none bg-transparent text-sm leading-5.25 outline-none placeholder:text-muted-foreground read-only:text-muted-foreground"
    />
  );
}

// The box itself: whom it is for, the words, who answers, and the button that sends.
function Box({
  work,
  who,
  isOff,
  onSend,
}: {
  readonly work: WorkView;
  readonly who: Chosen | null;
  /** The words cannot be sent now, or there are none. */
  readonly isOff: boolean;
  readonly onSend: () => void;
}) {
  const { workId, projectId } = work;
  const { isSending } = useBox(workId);
  return (
    <div className="relative flex flex-col gap-1.75 rounded-[18px] border border-input bg-card pt-2.5 pe-3 pb-2.25 ps-3.5 focus-within:border-primary">
      <ToTheWhole />
      <Field workId={workId} onSend={onSend} />
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        {who === null ? null : (
          <WhoAnswers {...{ who, projectId }} onChoose={(next) => chooseAnswerer(workId, next)} />
        )}
        <span className="inline-flex items-center gap-1.25 text-[0.8125rem] text-soft">
          <ShieldCheckIcon aria-hidden className="size-3.75" />
          Only proposes
        </span>
        <button
          type="button"
          aria-label={isSending ? "Sending" : "Send"}
          disabled={isOff}
          onClick={onSend}
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default disabled:bg-secondary disabled:text-muted-foreground"
        >
          <ArrowUpIcon aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}

// Whether an agent other than this one is at work now.
const othersWork = (run: RunView | null, agent: AgentId) =>
  run !== null &&
  stepsOfNow(run).works.some(({ stepId }) => {
    const step = run.workflow.steps.find(({ id }) => id === stepId);
    return step !== undefined && "agent" in step && step.agent !== agent;
  });

// The box with what stands over it: why nobody can answer, and what waits for the person elsewhere.
function Foot({
  work,
  run,
  onPlace,
  chat,
}: Pick<WholeTabProps, "work" | "run" | "onPlace"> & { readonly chat: AskChat | null }) {
  const { workId } = work;
  const { agents } = useHost();
  const { askWorkflow } = useCalls();
  const { words, chosen, tried, isSending, problem } = useBox(workId);
  // Also true before the chat is read, when nobody knows whether these words begin it.
  const isOld = useArrivals(workId, chat);
  const isLost = useLost() !== null;
  // The page says itself that it lost its connection.
  const isNotRead = chat?.hasFailed === true && !isLost;
  const who = whoAnswers(work, agents, chosen, chat?.by ?? null);
  const ready = answerersOf(agents);
  // An empty list also means that the app has not looked for them yet.
  const isReady = agents.length === 0 || (who !== null && ready.includes(who.agent));
  const isOff = isOld || isSending || !isReady || words.trim() === "";
  const send = () => {
    if (isOff) return;
    const after = newestOfPerson(chat?.lines ?? []);
    const first = chat === null ? who : null;
    void sendBox(askWorkflow, workId, { first, after, agent: who?.agent ?? null });
  };
  return (
    <div className="flex flex-col gap-2.5 px-4 pt-2.5 pb-4" {...savedAsTyped}>
      {isReady || who === null ? null : (
        <NotReadyNotice
          agent={who.agent}
          othersWork={othersWork(run, who.agent)}
          others={ready}
          onChoose={(agent) => chooseAnswerer(workId, { agent, model: null, effort: null })}
        />
      )}
      <WaitsNotice {...{ work, run, onPlace }} />
      {problem ? <ProblemNote problem={problem} /> : null}
      {tried?.isUnsure ? <UnsureNote isOld={isOld} /> : isNotRead ? <NotReadNote /> : null}
      {/* It comes when another agent is chosen, so it is read out then. */}
      <p role="status" className="text-[0.8125rem] text-soft empty:hidden">
        {firstAnswerer({ tried, words }, who?.agent ?? null)}
      </p>
      <Box {...{ work, who, isOff }} onSend={send} />
    </div>
  );
}

/** The foot of the tab "Chat": the box, or why there is none. */
export function AskFoot({ work, run, onPlace }: WholeTabProps) {
  const { WorkflowChat } = useHost();
  if (useIsArchived(work)) {
    return (
      <p data-ask-foot className="px-5 py-4 text-sm text-soft">
        This work is in the archive, so nobody answers here. Unarchive it to ask again.
      </p>
    );
  }
  return (
    <section data-ask-foot aria-label="Write to the whole workflow">
      <WorkflowChat chatId={work.workflowChatId ?? null}>
        {(chat) => <Foot {...{ work, run, onPlace, chat }} />}
      </WorkflowChat>
    </section>
  );
}

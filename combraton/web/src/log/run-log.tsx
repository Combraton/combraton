// One log of what every agent did in a run, in the order of time.
import type { RunLog, RunView, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { type ChatShow, type LogChat, useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { newsOf } from "../receipt/words.ts";
import { ChatTools } from "../step/chat-tools.tsx";
import { WentWrong } from "../step/went-wrong.tsx";
import { useAnswer } from "../use-answer.ts";
import { stepName } from "../work/reading.ts";
import { CopyRun } from "./copy-run.tsx";
import { LogEnd } from "./log-end.tsx";
import { keyOfLine, logLines } from "./log-lines.tsx";
import { RunDetails } from "./run-details.tsx";
import { useOpenStep } from "./step-row.tsx";
import { lastTrouble } from "./trouble.ts";
import { LoggedRunContext } from "./who.tsx";

interface Filter {
  readonly show: ChatShow;
  readonly query: string;
  readonly goTo: { readonly key: string; readonly asked: number } | null;
}

const everything: Filter = { show: "everything", query: "", goTo: null };
const nothing: RunLog = { chats: [], lines: [] };

// As wide as in a chat. The card at the right keeps its place until the page is too narrow for both.
const lane =
  "mx-auto w-full max-w-[51.75rem] px-6 @max-[81.875rem]:max-w-[66.25rem] @max-[81.875rem]:pe-64 @max-[56.25rem]:pe-6 @max-[38.75rem]:px-3";

// Asked again when a step begins or ends, and when the person has answered.
function useRunLog(run: RunView, tries: number) {
  const { runLog } = useCalls();
  const { runId, requests, pause } = run;
  const ask = useCallback(() => runLog({ runId }), [runLog, runId]);
  const open = requests.map(({ requestId }) => requestId).join();
  const started = run.steps.map(({ startedAt, endedAt }) => `${startedAt} ${endedAt}`).join();
  return useAnswer(ask, [newsOf(run), started, open, pause?.why, tries].join());
}

const chatsOf = (run: RunView, chats: RunLog["chats"]): readonly LogChat[] =>
  chats.map(({ stepId, chatId, from }) => {
    const isWorking = run.steps.some(
      (step) =>
        step.stepId === stepId &&
        step.chatId === chatId &&
        (step.state === "working" || step.state === "needsYou"),
    );
    return { stepId, chatId, from, name: stepName(run.workflow, stepId), isWorking };
  });

// The steps that another path or a chat did before have no lines of this run.
function TakenOver({ run }: { readonly run: RunView }) {
  const names = run.steps
    .filter(({ reused }) => reused)
    .map(({ stepId }) => `"${stepName(run.workflow, stepId)}"`);
  if (names.length === 0) return null;
  const words = names.length === 1 ? "was" : "were";
  return (
    <p className="px-1 text-xs text-muted-foreground wrap-anywhere">
      {names.join(", ")} {words} taken over, so what happened there is not in this log.
    </p>
  );
}

interface LogViewProps {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

// What stays above the lines while they scroll.
function Head({
  work,
  run,
  lines,
  filter,
  onFilter,
}: Pick<LogViewProps, "work" | "run"> & {
  readonly lines: RunLog["lines"];
  readonly filter: Filter;
  readonly onFilter: (filter: Filter) => void;
}) {
  const trouble = lastTrouble(lines, run, work.runs);
  const goToIt = (number: number) => {
    const asked = (filter.goTo?.asked ?? 0) + 1;
    onFilter({ ...everything, goTo: { key: keyOfLine(number), asked } });
  };
  return (
    <>
      <div className="-mx-4 -mb-2">
        <ChatTools
          {...filter}
          search="Search all steps"
          onShow={(show) => onFilter({ ...filter, show, goTo: null })}
          onQuery={(query) => onFilter({ ...filter, query, goTo: null })}
        >
          <CopyRun {...{ work, run }} />
        </ChatTools>
      </div>
      {trouble ? (
        <WentWrong {...trouble} go={{ words: "Go to it", to: () => goToIt(trouble.number) }} />
      ) : null}
      <TakenOver run={run} />
    </>
  );
}

/** The log of a run with its filter, its search and what went wrong last. */
export function RunLogView({ work, run, onPlace }: LogViewProps) {
  const { RunLines } = useHost();
  const [filter, setFilter] = useState(everything);
  const [tries, setTries] = useState(0);
  const { value, problem } = useRunLog(run, tries);
  const openStep = useOpenStep(run, onPlace);
  const { chats, lines } = value ?? nothing;
  // After a failure there may be more than the old answer has.
  const own = problem ? "failed" : value ? "there" : "loading";
  return (
    <LoggedRunContext value={{ work, run, onOpen: openStep }}>
      <section aria-label="Log" className="@container relative flex min-h-fit flex-1 flex-col">
        {/* The list keeps room for its bar at both sides, and so does this. */}
        <div className="scrollbar-gutter-both shrink-0 overflow-hidden">
          <div className={lane}>
            <div className="flex flex-col gap-2 border-b pb-2">
              <Head {...{ work, run, lines, filter }} onFilter={setFilter} />
              {problem ? (
                <ProblemNote problem={problem}>
                  <Button size="small" onClick={() => setTries(tries + 1)}>
                    Try again
                  </Button>
                </ProblemNote>
              ) : null}
            </div>
          </div>
        </div>
        <RunLines
          chats={chatsOf(run, chats)}
          lines={logLines(run, lines)}
          {...{ own, lane }}
          {...filter}
        >
          <LogEnd {...{ work, run, onPlace }} onOpenStep={openStep} />
        </RunLines>
        <div className="scrollbar-gutter-both shrink-0 overflow-hidden">
          <p className={`py-2.5 text-center text-[0.8125rem] text-muted-foreground ${lane}`}>
            Pick a step above to ask its agent about what it did.
          </p>
        </div>
        <RunDetails {...{ work, run, onPlace }} />
      </section>
    </LoggedRunContext>
  );
}

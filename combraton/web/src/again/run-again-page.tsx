// "Run it again": the question before another run of the whole drawing.
import { keysHidden } from "@combraton/drawing";
import type { RunAgain, RunView, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { countsOf } from "../bars/run-words.ts";
import { useCalls } from "../calls.ts";
import { SheetContext } from "../frame/step-sheet.tsx";
import type { Frame } from "../frame/use-frame.ts";
import type { WorkPlace } from "../host.ts";
import { capital } from "../receipt/words.ts";
import { StepPanel } from "../step/step-panel.tsx";
import { useAnswer } from "../use-answer.ts";
import { shownWorkflow, stepName } from "../work/reading.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { lastRunNotes } from "./notes.ts";
import { QuestionPage } from "./question-page.tsx";
import type { Asked } from "./question-panel.tsx";
import { chatStepOf } from "./start-words.ts";
import { newsOfWork, toldNow, useQuestion } from "./use-question.ts";

const title = "Run it again";

interface PageProps extends Pick<WorkScreenProps, "work" | "place" | "onPlace"> {
  /** The run that the person came from. It is over. */
  readonly run: RunView;
  readonly frame: Frame;
}

// What a step of the drawing will be told. It has not run, so nothing of an older run stands there.
function StepToCome({ work, place, onPlace, frame }: Omit<PageProps, "run">) {
  const { runId, stepId } = place;
  const onBack = () => frame.leave?.();
  if (stepId === null) return null;
  return (
    <SheetContext value={{ label: `Back to “${title}”`, onBack, onDrawing: null }}>
      <StepPanel
        key={stepId}
        work={{ ...work, runs: [] }}
        run={null}
        plainChat={null}
        stepId={stepId}
        onPlace={(next) => onPlace({ page: "again", runId, ...next })}
        onClose={onBack}
        isBoth={false}
      />
    </SheetContext>
  );
}

// The run that the server calls the last one. The person can have come from an older one.
function lastRunOf({ runs }: WorkView, from: RunView, told: RunAgain | null): RunView {
  const paths = told?.last.paths.map(({ runId }) => runId) ?? [];
  if (paths.includes(from.runId)) return from;
  return runs.findLast(({ runId }) => paths.includes(runId)) ?? runs.at(-1) ?? from;
}

function whatHappens(work: WorkView, run: RunView, lastRun: string): readonly string[] {
  const count = work.workflow?.steps.length ?? 0;
  const chat = chatStepOf(work);
  const steps =
    count === 1
      ? "Its one step runs"
      : chat === null
        ? `All ${count} steps run, from the first one`
        : `${count - 1} of ${count} steps run. “${stepName(run.workflow, chat)}” is your chat, and is taken over`;
  return [
    steps,
    "It works in its own new copy of your folder",
    `${capital(lastRun)} and its result stay in the list`,
  ];
}

function askedAbout(work: WorkView, from: RunView, told: RunAgain | null): Asked {
  const run = lastRunOf(work, from, told);
  const source = told === null ? "the last run" : `run ${told.last.number}`;
  return {
    title,
    about: "A new run",
    run,
    source,
    happens: whatHappens(work, run, source),
    notes: told && lastRunNotes(told),
    goal: keysHidden(told?.goal ?? work.goal),
    isOtherGoal: run.goal !== undefined,
  };
}

/** The page of the question. */
export function RunAgainPage({ work, run, place, onPlace, frame }: PageProps) {
  const { runId, stepId } = place;
  const { workId } = work;
  const { toRunAgain, runAgain } = useCalls();
  const ask = useCallback(() => toRunAgain({ workId }), [toRunAgain, workId]);
  // The page can hear nothing of what was written in a chat, so after a refusal the question asks anew.
  const [refusals, setRefusals] = useState(0);
  const answered = useAnswer(ask, `${newsOfWork(work)} ${refusals}`);
  const told = toldNow(answered, work);
  const toNewest = () => onPlace({ runId: null });
  const question = useQuestion(work, {
    told: told && { number: told.number, goal: told.goal },
    problem: answered.problem,
    begin: (now) =>
      runAgain({ workId, ...now }).catch((error: unknown) => {
        setRefusals((count) => count + 1);
        throw error;
      }),
    onBegan: toNewest,
  });
  const workflow = shownWorkflow(work, null);
  return (
    <QuestionPage
      {...{ work, frame, question }}
      asked={askedAbout(work, run, told)}
      barLine={workflow === null ? "" : countsOf(workflow, chatStepOf(work))}
      cards={{
        openId: stepId,
        onOpen: (next) => onPlace({ page: "again", runId, stepId: next }),
      }}
      step={stepId === null ? null : <StepToCome {...{ work, place, onPlace, frame }} />}
      onOther={toNewest}
    />
  );
}

/** Whether this place asks to run the work again. Only a run that is on the page can be run again. */
export const isAgainPage = ({ page }: WorkPlace, run: RunView | null): run is RunView =>
  page === "again" && run !== null;

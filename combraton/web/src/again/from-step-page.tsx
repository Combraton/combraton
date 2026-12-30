// "Start from a step": the person chooses the step on the drawing, and then reads what the new run
// takes over, what it does anew, and what it does not get.
import { keysHidden } from "@combraton/drawing";
import type { RunView, StartPlaces, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { CommandsInSight } from "../bars/commands-to-read.tsx";
import { useCalls } from "../calls.ts";
import type { CardModel } from "../drawing/cards.ts";
import { stepOrder } from "../drawing/places.ts";
import type { Frame } from "../frame/use-frame.ts";
import { DrawnProjectContext, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useNow } from "../parts/use-now.ts";
import { type Answered, useAnswer } from "../use-answer.ts";
import { goalOfRun, shownRun, shownWorkflow, stepName } from "../work/reading.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { useAllRuns } from "./all-runs.ts";
import { ChooseStep } from "./choose-step.tsx";
import { fromStepLines, fromStepNotes, stepsThatCanRun } from "./from-step-words.ts";
import { OldRunWaits } from "./old-run.tsx";
import { QuestionPage } from "./question-page.tsx";
import type { Asked } from "./question-panel.tsx";
import { sourceName, whenWords } from "./run-list-words.ts";
import type { CanStart } from "./start-words.ts";
import type { ShownWork } from "./use-shown-work.ts";
import { newsOfWork, toldNow, useQuestion } from "./use-question.ts";

interface PageProps extends Pick<WorkScreenProps, "place" | "onPlace"> {
  readonly frame: Frame;
}

interface AskProps extends PageProps {
  /** The work of now, whose drawing the new run begins with. */
  readonly work: WorkView;
  /** The run that the new one goes on from. */
  readonly run: RunView;
  readonly answered: Answered<StartPlaces>;
  /** The step to start from. `null` while the server looks. */
  readonly start: CanStart | null;
  readonly stepId: string;
}

function useAsked({
  work,
  run,
  answered,
  start,
  stepId,
}: AskProps): Asked & { readonly number: number } {
  const { list } = useAllRuns();
  const now = useNow(true, 60_000);
  const source = sourceName(list, run);
  const workflow = shownWorkflow(work, null) ?? run.workflow;
  const number = stepOrder(workflow).indexOf(stepId) + 1;
  const goal = keysHidden(answered.value?.goal ?? work.goal);
  const about = start && { work, workflow, place: start, source };
  // The files of a question are saved only when the step after it begins.
  const isQuestion = workflow.steps.find(({ id }) => id === stepId)?.kind === "question";
  const when = start === null || isQuestion ? "" : whenWords(start.filesFrom, now);
  return {
    number,
    title: `Start from step ${number}`,
    about: `“${stepName(workflow, stepId)}”`,
    run,
    source,
    happens: about ? fromStepLines(about) : [],
    notes: about && fromStepNotes(about, { run, when }),
    steps: start ? stepsThatCanRun(workflow, start.again) : undefined,
    goal,
    isOtherGoal: goalOfRun(work, run) !== goal,
  };
}

// A card whose result is taken over. It does not run, so nothing of its plan stands there.
const takenCard = (card: CardModel, source: string): CardModel => ({
  ...card,
  says: `Taken over from ${source}`,
  uses: null,
  during: null,
  command: null,
  showsCommand: false,
  leads: null,
  state: { word: `Taken over from ${source}`, tone: "quiet" },
  loud: null,
});

function AskFromStep(props: AskProps) {
  const { work, run, answered, start, stepId, onPlace, frame } = props;
  const { runId } = run;
  const { startFromStep } = useCalls();
  const { number, ...asked } = useAsked(props);
  const toNewest = () => onPlace({ runId: null });
  const question = useQuestion(work, {
    told: start && toldNow(answered, work),
    problem: answered.problem,
    // Its goal is the one that was typed or that of the old run, and neither changes any more.
    begin: ({ seen, number: next }) => startFromStep({ runId, stepId, seen, number: next }),
    onBegan: toNewest,
  });
  const kept = new Set(start?.kept);
  const choose = (next: string | null) => {
    if (question.isStarting) return;
    question.start.giveUp();
    onPlace({ page: "from", runId, stepId: next });
  };
  return (
    <CommandsInSight
      work={work}
      isDraft={false}
      isAgain
      steps={asked.steps}
      onPlan={() => undefined}
    >
      <QuestionPage
        {...{ work, frame, question, asked }}
        barLine={`From step ${number}`}
        cards={{
          openId: stepId,
          onOpen: choose,
          change: (card) => (kept.has(card.step.id) ? takenCard(card, asked.source) : card),
        }}
        cardsAnswer
        onOther={toNewest}
        more={
          <Button
            className="min-h-10.5"
            disabled={question.isStarting}
            onClick={() => choose(null)}
          >
            Choose another step
          </Button>
        }
      />
    </CommandsInSight>
  );
}

function FromStep(props: PageProps & Pick<AskProps, "work" | "run">) {
  const { work, run, place } = props;
  const { runId } = run;
  const { stepId } = place;
  const { startPlaces } = useCalls();
  const ask = useCallback(() => startPlaces({ runId }), [startPlaces, runId]);
  const answered = useAnswer(ask, `${newsOfWork(work)} ${run.mergedAt} ${run.folderRemoved}`);
  // While its own run begins the server refuses another one, and what it said before is still true.
  const places = toldNow({ ...answered, problem: null }, work)?.places ?? null;
  const pressed = places?.find((one) => one.stepId === stepId);
  // While nobody knows yet whether it can be the start, the question stands there with Run off.
  if (stepId !== null && (places === null || pressed?.canStart)) {
    const start = pressed?.canStart ? pressed : null;
    return <AskFromStep {...props} {...{ answered, start, stepId }} />;
  }
  const { problem } = answered;
  const shown = work.runs.includes(run) ? work : { ...work, runs: [run] };
  return <ChooseStep {...props} {...{ places, problem }} work={shown} />;
}

/** Whether this place asks from which step a new run is to start. */
export const isFromPage = ({ page }: WorkPlace, { runs }: WorkView): boolean =>
  page === "from" && runs.length > 0;

/**
 * The page of both. It stays while its own run begins, although the run that it goes on from is an old
 * one from then on.
 */
export function FromStepPage({ shown, ...props }: PageProps & { readonly shown: ShownWork }) {
  const { runId } = props.place;
  const { work, waits } = shown;
  const now = useAllRuns().now ?? work;
  const here =
    work.runs.find((run) => run.runId === runId) ?? (runId === null ? shownRun(work, null) : null);
  const [kept, setKept] = useState(here);
  if (here !== null && here !== kept) setKept(here);
  const run = here ?? kept ?? (waits === null ? shownRun(work, null) : null);
  if (run === null) return <OldRunWaits waits={waits ?? "looking"} onPlace={props.onPlace} />;
  return (
    <DrawnProjectContext value={work.projectId}>
      <FromStep key={run.runId} {...props} work={now} run={run} />
    </DrawnProjectContext>
  );
}

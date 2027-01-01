// "Plan": what the workflow is for, what it will run on this computer, and who changed it.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { type ReactNode, useEffect, useRef } from "react";

import { useCopied } from "../again/copied.tsx";
import { CopiedFrom, TakenOverAnswers } from "../again/copy-in-plan.tsx";
import { sortProblems } from "../bars/rule-list.ts";
import { SaveAsTemplate } from "../bars/save-as-template.tsx";
import { templateOf } from "../drawing/two-paths.ts";
import { BlankAnswers } from "../edit/blank-answers.tsx";
import { ChangeInWords } from "../edit/change-in-words.tsx";
import { everyProblem } from "../edit/checks.ts";
import type { Drawing } from "../edit/drawing-store.ts";
import { Notices } from "../edit/notices.tsx";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import type { WorkPlace } from "../host.ts";
import { scrollIntoSight } from "../parts/into-sight.ts";
import { PlanSchedule } from "../schedule/plan-schedule.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { useSavedWork } from "../work/work-without-keys.ts";
import { PlanCommands } from "./plan-commands.tsx";
import { PlanHistory } from "./plan-history.tsx";
import { PlanPart } from "./plan-part.tsx";
import { PlanBroken, PlanRules } from "./plan-rules.tsx";
import { PlanGoal, PlanName } from "./plan-words.tsx";

interface PlanProps {
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

// What the person is to do first gets the keyboard: an empty answer, or else the first problem. Never
// taken away from somebody who is busy somewhere else.
function useFirstThing() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    const first =
      box.current?.querySelector<HTMLElement>("[data-needs-answer]") ??
      box.current?.querySelector<HTMLElement>("ul[aria-label^='To fix'] button");
    first?.focus({ preventScroll: true });
    scrollIntoSight(first);
  }, []);
  return box;
}

// The person's answers in the blanks. They stand first: without them nothing runs.
function PlanAnswers({
  children,
  drawing,
  missing,
}: {
  readonly children: ReactNode;
  readonly drawing: Drawing;
  readonly missing: number;
}) {
  const title =
    missing === 0
      ? "Your answers"
      : missing === 1
        ? "1 answer is missing"
        : `${missing} answers are missing`;
  return (
    <PlanPart name="answers" title={title} action={<TakenOverAnswers drawing={drawing} />}>
      <div {...savedAsTyped} className="text-[0.8125rem]">
        {children}
      </div>
    </PlanPart>
  );
}

function Template({
  work,
  run,
  drawing,
}: Omit<PlanProps, "onPlace"> & { readonly drawing: Drawing }) {
  const saved = useSavedWork(work);
  const ran = saved.runs.find((one) => one.runId === run?.runId);
  const of = ran === undefined ? { workflow: drawing.workflow } : templateOf(saved, ran);
  return (
    <div className="flex flex-wrap items-center gap-2 pt-3.5 text-[0.8125rem] text-muted-foreground">
      <SaveAsTemplate projectId={work.projectId} {...of} />
      <p>It keeps the steps, not the results.</p>
    </div>
  );
}

// Everything of a drawing that is there. In a draft what the person changes counts at once.
function Drawn({ work, run, drawing, onPlace }: PlanProps & { readonly drawing: Drawing }) {
  const edits = useDrawingEdits(work);
  const { store } = edits;
  const canChange = run === null && work.state === "draft";
  const problems = everyProblem(work, drawing);
  const { broken, missing, looks } = sortProblems(problems, drawing);
  const open = (stepId: string) => onPlace({ stepId });
  // A copy begins with its new goal, because that is what its steps are to be read for.
  const isCopy = useCopied().oldId !== null;
  const goal = <PlanGoal {...{ work, run, edits }} />;
  return (
    <>
      {canChange ? (
        // Beside the drawing the strip over it says this. Here nobody could see that strip.
        <div className="pt-3.25 empty:hidden @min-beside/work:hidden">
          <Notices edits={edits} />
        </div>
      ) : null}
      {canChange ? <PlanBroken {...{ work, drawing, broken, store }} onOpen={open} /> : null}
      {isCopy ? goal : null}
      {canChange && drawing.workflow.blanks.length > 0 ? (
        <PlanAnswers drawing={drawing} missing={missing.length}>
          <BlankAnswers drawing={drawing} store={store} onOpen={open} />
        </PlanAnswers>
      ) : null}
      {work.oldDraftStays && canChange ? (
        <p className="border-b py-3.25 text-[0.8125rem]">{work.oldDraftStays}</p>
      ) : null}
      {isCopy ? null : goal}
      <PlanSchedule {...{ work, onPlace }} />
      <PlanName {...{ work, drawing, edits, canChange }} />
      {canChange ? (
        <PlanPart title="Change the drawing">
          <ChangeInWords work={work} />
        </PlanPart>
      ) : null}
      <PlanCommands {...drawing} />
      <PlanRules problems={[...broken, ...looks]} isBroken={canChange && broken.length > 0} />
      <PlanHistory work={work} />
      <CopiedFrom />
      {run !== null || canChange ? <Template {...{ work, run, drawing }} /> : null}
    </>
  );
}

/** The Plan of a draft and of a run. */
export function PlanTab({ work, run, onPlace }: PlanProps) {
  const box = useFirstThing();
  const edits = useDrawingEdits(work);
  const drawing = run === null ? edits.drawing : { workflow: run.workflow, values: work.values };
  return (
    <div ref={box} className="px-5 pt-1 pb-4.5" onBlur={edits.store.leaveField}>
      {drawing ? (
        <Drawn {...{ work, run, drawing, onPlace }} />
      ) : (
        <>
          <PlanGoal {...{ work, run, edits }} />
          <PlanHistory work={work} />
        </>
      )}
    </div>
  );
}

// What the workflow is for: the goal in the words of the person, its name, and what it does.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { CopyGoalField, useCopyGoal } from "../again/copy-goal.tsx";
import { isCopy } from "../again/typed-goals.ts";
import { OldGoal, useGoalTitle } from "../again/copy-in-plan.tsx";
import { ChangeGoal } from "../bars/change-goal.tsx";
import { filled, inTurnSentence } from "../drawing/words.ts";
import type { Drawing, DrawingStore, Edits } from "../edit/drawing-store.ts";
import { DrawingWords } from "../edit/drawing-words.tsx";
import { Notices } from "../edit/notices.tsx";
import { Button } from "../parts/button.tsx";
import { goalOfRun } from "../work/reading.ts";
import { PlanPart } from "./plan-part.tsx";

type Editing = Edits & { readonly store: DrawingStore };

/** The goal, and the way to another one as long as nothing has run. */
export function PlanGoal({
  work,
  run,
  edits,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly edits: Editing;
}) {
  const goal = run === null ? work.goal : goalOfRun(work, run);
  const { isOpen, close, button } = useCopyGoal(work);
  // An agent can draw anew for another goal, and a copy keeps its steps.
  const isDrawnFor = work.origin.kind === "agent" && work.startedFromChat === null;
  const couldChange = isDrawnFor || isCopy(work);
  return (
    <PlanPart
      name="goal"
      title={useGoalTitle(work)}
      action={run === null ? (button ?? <ChangeGoal work={work} edits={edits} />) : null}
    >
      {isOpen ? (
        <CopyGoalField {...{ work, edits }} onClose={close} />
      ) : (
        <p className="text-sm leading-5.25 whitespace-pre-wrap wrap-anywhere text-soft">
          {goal.trim() === "" ? "Nobody wrote a goal." : goal}
        </p>
      )}
      <OldGoal work={work} />
      {run !== null && couldChange ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          You can change the goal only before the run.
        </p>
      ) : null}
    </PlanPart>
  );
}

const Words = ({
  name,
  summary,
  inTurn,
}: {
  readonly name: string;
  readonly summary: string;
  readonly inTurn: string | null;
}) => (
  <div className="flex flex-col gap-1 text-sm leading-5.25 wrap-anywhere">
    <p className="text-soft">{name === "" ? "It has no name yet." : name}</p>
    {summary === "" ? null : <p className="whitespace-pre-wrap text-muted-foreground">{summary}</p>}
    {inTurn === null ? null : <p className="text-[0.8125rem] text-muted-foreground">{inTurn}</p>}
  </div>
);

/** The name and the summary. `canChange` as long as it is a draft. */
export function PlanName({
  work,
  drawing,
  edits,
  canChange,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly edits: Editing;
  readonly canChange: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const { workflow, values } = drawing;
  const fill = (text: string) => filled(text, workflow, values).trim();
  const inTurn = inTurnSentence(workflow, work.goal);
  return (
    <PlanPart
      name="name"
      title="Name and summary"
      action={
        canChange ? (
          <Button
            size="small"
            aria-label="Change the name and the summary"
            onClick={() => setOpen(true)}
          >
            Change
          </Button>
        ) : null
      }
    >
      <Words name={fill(workflow.name)} summary={fill(workflow.summary)} inTurn={inTurn} />
      {isOpen ? (
        <DrawingWords
          drawing={drawing}
          store={edits.store}
          notices={<Notices edits={edits} />}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </PlanPart>
  );
}

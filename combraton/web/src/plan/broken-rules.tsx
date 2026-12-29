// Each broken rule in the Plan: what is wrong, where, and the way to mend it.
import { fixProblem, type Problem } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";

import { filled } from "../drawing/words.ts";
import { problemKey } from "../edit/checks.ts";
import type { Drawing, DrawingStore } from "../edit/drawing-store.ts";
import { FixButton } from "../edit/problem-list.tsx";
import { textAtStep } from "../edit/problem-words.ts";
import { needsProposal } from "../mending/needs-proposal.ts";
import { ProposeMending } from "../mending/propose-mending.tsx";
import { Button } from "../parts/button.tsx";
import { NoteBox } from "../parts/note-box.tsx";

interface BrokenProps {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  readonly onOpen: (stepId: string) => void;
}

function BrokenRule({
  work,
  drawing,
  problem,
  store,
  onOpen,
}: BrokenProps & { readonly problem: Problem }) {
  const { workflow, values } = drawing;
  const step = workflow.steps.find(({ id }) => id === problem.stepId);
  const named = filled(step?.name ?? "", workflow, values).trim();
  const name = named === "" ? "a step without a name" : named;
  const isWhole = needsProposal(problem, workflow);
  return (
    <li>
      <NoteBox
        look="needsYou"
        sign={<TriangleAlertIcon />}
        title={textAtStep(problem, drawing)}
        actions={
          <>
            <FixButton {...{ drawing, problem, store }} />
            {step ? (
              <Button
                size="small"
                aria-label={
                  named === "" ? "Go to the step without a name" : `Go to the step ${named}`
                }
                onClick={() => onOpen(step.id)}
              >
                Go to the step
              </Button>
            ) : null}
          </>
        }
      >
        <p className="wrap-anywhere">
          Where: <b className="font-semibold">{step ? name : "the whole drawing"}</b>
        </p>
        {isWhole ? <ProposeMending {...{ work, problem }} isInPlan /> : null}
        {isWhole || fixProblem(workflow, problem) ? null : <p>It is mended in its own card.</p>}
      </NoteBox>
    </li>
  );
}

/** Every broken rule. The way to mend it stands right there. */
export function BrokenRules({
  broken,
  ...props
}: BrokenProps & { readonly broken: readonly Problem[] }) {
  return (
    <ul aria-label="To fix before it can run" className="flex flex-col gap-2.5">
      {broken.map((problem) => (
        <BrokenRule key={problemKey(problem)} {...props} problem={problem} />
      ))}
    </ul>
  );
}

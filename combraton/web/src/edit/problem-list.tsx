import { fixProblem, type Problem } from "@combraton/drawing";
import { TriangleAlertIcon } from "lucide-react";

import { filled } from "../drawing/words.ts";
import { Button } from "../parts/button.tsx";
import type { Drawing, DrawingStore } from "./drawing-store.ts";

/** "Fix it", only where the checker knows one safe way to mend the problem. */
export function FixButton({
  drawing,
  problem,
  store,
}: {
  readonly drawing: Drawing;
  readonly problem: Problem;
  readonly store: DrawingStore;
}) {
  if (fixProblem(drawing.workflow, problem) === null) return null;
  const mend = () =>
    store.change((now) => ({
      ...now,
      workflow: fixProblem(now.workflow, problem) ?? now.workflow,
    }));
  return (
    <Button size="small" onClick={mend}>
      Fix it
    </Button>
  );
}

function MustFix({
  drawing,
  problem,
  store,
  onOpen,
}: {
  readonly drawing: Drawing;
  readonly problem: Problem;
  readonly store: DrawingStore;
  readonly onOpen: (stepId: string) => void;
}) {
  const { stepId } = problem;
  const step = drawing.workflow.steps.find(({ id }) => id === stepId);
  const name = filled(step?.name ?? "without a name", drawing.workflow, drawing.values);
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-error" />
      <span className="min-w-0 flex-1 basis-60 wrap-anywhere">{problem.text}</span>
      <FixButton drawing={drawing} problem={problem} store={store} />
      {stepId === null || !step ? null : (
        <Button size="small" aria-label={`Open the step ${name}`} onClick={() => onOpen(stepId)}>
          Open the step
        </Button>
      )}
    </li>
  );
}

const keyOf = ({ rule, stepId, text }: Problem) => `${rule} ${stepId} ${text}`;

// Quiet hints. Many of them are folded away, so that they never hide what must be done.
function Looks({ problems }: { readonly problems: readonly Problem[] }) {
  const lines = problems.map((problem) => (
    <p key={keyOf(problem)} className="text-xs text-muted-foreground wrap-anywhere">
      Worth a look: {problem.text}
    </p>
  ));
  if (problems.length <= 2) return lines;
  return (
    <details className="flex flex-col gap-1">
      <summary className="cursor-pointer text-xs text-muted-foreground">
        {problems.length} things worth a look
      </summary>
      {lines}
    </details>
  );
}

/** What is wrong with the drawing, first what must be fixed, then quietly what is worth a look. */
export function ProblemList({
  drawing,
  problems,
  store,
  onOpen,
}: {
  readonly drawing: Drawing;
  readonly problems: readonly Problem[];
  readonly store: DrawingStore;
  readonly onOpen: (stepId: string) => void;
}) {
  const must = problems.filter(({ level }) => level === "mustFix");
  const looks = problems.filter(({ level }) => level === "look");
  return (
    <>
      {must.length > 0 ? (
        <ul aria-label="To fix before it can run" className="flex flex-col gap-1.5">
          {must.map((problem) => (
            <MustFix
              key={keyOf(problem)}
              drawing={drawing}
              problem={problem}
              store={store}
              onOpen={onOpen}
            />
          ))}
        </ul>
      ) : null}
      {looks.length > 0 ? <Looks problems={looks} /> : null}
    </>
  );
}

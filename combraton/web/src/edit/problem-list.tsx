import { fixProblem, type Problem } from "@combraton/drawing";
import { TriangleAlertIcon } from "lucide-react";

import { filled } from "../drawing/words.ts";
import { type Until, untilWords } from "../bars/rule-list.ts";
import { Button } from "../parts/button.tsx";
import { SoftScroll } from "../parts/soft-scroll.tsx";
import { problemKey } from "./checks.ts";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";

/** "Fix it", only where the checker knows one safe way to mend the problem. */
export function FixButton({
  drawing,
  problem,
  store,
  look = "normal",
}: {
  readonly drawing: Drawing;
  readonly problem: Problem;
  readonly store: Changes;
  /** "main" where it is the only thing to mend. */
  readonly look?: "main" | "normal";
}) {
  if (fixProblem(drawing.workflow, problem) === null) return null;
  const mend = () =>
    store.change((now) => ({
      ...now,
      workflow: fixProblem(now.workflow, problem) ?? now.workflow,
    }));
  return (
    <Button size="small" look={look} onClick={mend}>
      Fix it
    </Button>
  );
}

function MustFix({
  drawing,
  problem,
  store,
  isOnly,
  onOpen,
}: {
  readonly drawing: Drawing;
  readonly problem: Problem;
  readonly store: Changes;
  readonly isOnly: boolean;
  readonly onOpen: (stepId: string) => void;
}) {
  const { stepId } = problem;
  const step = drawing.workflow.steps.find(({ id }) => id === stepId);
  const name = filled(step?.name ?? "without a name", drawing.workflow, drawing.values);
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      {/* The strip says the only one in its first words, right before these buttons. */}
      {isOnly ? null : (
        <>
          <TriangleAlertIcon aria-hidden className="mx-0.5 size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1 basis-60 wrap-anywhere">{problem.text}</span>
        </>
      )}
      <FixButton
        drawing={drawing}
        problem={problem}
        store={store}
        look={isOnly ? "main" : "normal"}
      />
      {stepId === null || !step ? null : (
        <Button size="small" aria-label={`Open the step ${name}`} onClick={() => onOpen(stepId)}>
          Open the step
        </Button>
      )}
    </li>
  );
}

/** What must be mended before a run, each with the way to mend it. Many of them scroll. */
export function ProblemList({
  drawing,
  problems,
  store,
  onOpen,
  until = "run",
  isNamed = problems.length > 1,
}: {
  readonly drawing: Drawing;
  readonly problems: readonly Problem[];
  readonly store: Changes;
  readonly onOpen: (stepId: string) => void;
  /** What waits for it. */
  readonly until?: Until;
  /** Whether each says what is wrong. A strip says it of a single one in its own first words. */
  readonly isNamed?: boolean;
}) {
  const isOnly = !isNamed;
  const list = (
    <ul
      aria-label={`To fix before it can ${untilWords[until]}`}
      className={`flex flex-col gap-1.5 ${isOnly ? "" : "py-1.25"}`}
    >
      {problems.map((problem) => (
        <MustFix key={problemKey(problem)} {...{ drawing, problem, store, isOnly, onOpen }} />
      ))}
    </ul>
  );
  return problems.length > 3 ? <SoftScroll inner="max-h-34">{list}</SoftScroll> : list;
}

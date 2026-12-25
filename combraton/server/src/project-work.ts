// The work of one project, small enough for its page: pictures without words, results and notes.
import type { Step, Workflow } from "@combraton/drawing";
import type {
  NoteFromWork,
  ProjectWork,
  RunView,
  SmallDrawing,
  SmallRun,
  StepView,
  WorkView,
} from "@combraton/drawing/views";
import { type MemoryError, ProjectMemory } from "@combraton/memory";
import * as Effect from "effect/Effect";

import { Live } from "./live.ts";
import { withoutAWord } from "./view.ts";

// The page shows three lines of a goal, and a project can have hundreds of them.
const mostOfAGoal = 400;

const beginningOf = (goal: string): string => {
  const letters = [...goal];
  return letters.length > mostOfAGoal ? `${letters.slice(0, mostOfAGoal - 1).join("")}…` : goal;
};

const smallDrawing = ({ steps, loops }: Workflow): SmallDrawing => ({
  steps: steps.map(({ id, kind, after }) => ({ id, kind, after })),
  loops: loops.map(({ from, backTo }) => ({ from, backTo })),
});

const smallRun = ({ path, startedAt, workflow, steps }: RunView): SmallRun => ({
  path,
  startedAt,
  workflow: smallDrawing(workflow),
  steps: steps.map(({ stepId, state, proved, reused, startedAt: at }) => ({
    stepId,
    state,
    proved,
    reused,
    startedAt: at,
  })),
});

const changesFiles = (step: Step) => step.kind === "agent" && step.files === "changes";

const provedIn = ({ workflow, steps }: RunView): ProjectWork["proved"] =>
  workflow.steps.flatMap((step) => {
    const isProved = steps.some(({ stepId, proved }) => stepId === step.id && proved);
    return step.kind === "check" && isProved ? [{ name: step.name, command: step.command }] : [];
  });

/** The line of the agent that ended last. One that changed files says more than one that only read. */
function resultOf({ workflow, steps }: RunView): string | null {
  const lastOf = (views: readonly StepView[]) =>
    views.toSorted((a, b) => (a.endedAt ?? "").localeCompare(b.endedAt ?? "")).at(-1);
  const said = (files: "changes" | "reads") =>
    steps.filter((view) => {
      const step = workflow.steps.find(({ id }) => id === view.stepId);
      const isIts = step?.kind === "agent" && step.files === files;
      return isIts && view.state === "done" && view.line !== withoutAWord;
    });
  return (lastOf(said("changes")) ?? lastOf(said("reads")))?.line ?? null;
}

const isOver = ({ state }: RunView) => state === "done" || state === "ended";

// A step that ran before there was a memory, or that is no agent's, has nothing kept for it.
const givenNothing = (error: MemoryError) =>
  (error.reason === "notFound"
    ? Effect.void
    : Effect.logWarning("What a step was given cannot be read", { error })
  ).pipe(Effect.as([]));

/** The notes of other work that the steps of this one were given, each once, the first one first. */
const givenTo = Effect.fnUntraced(function* ({ workId, projectId, runs }: WorkView) {
  const memory = yield* ProjectMemory;
  const rounds = runs
    .filter((run) => !isOver(run))
    .flatMap(({ runId, steps }) =>
      // What a second path took over was given to the first one, and that is not told twice.
      steps
        .filter(({ startedAt, reused }) => startedAt !== null && !reused)
        .flatMap(({ stepId, round: last }) =>
          Array.from({ length: last }, (_, index) => ({ runId, stepId, round: index + 1 })),
        ),
    );
  const packs = yield* Effect.forEach(rounds, (round) =>
    memory.show({ project: { id: projectId }, ...round }).pipe(
      Effect.map(({ items }) => items.map((item) => item.memory)),
      Effect.catch(givenNothing),
    ),
  );
  const notes = packs
    .flat()
    .flatMap(({ id, kind, text, source }): readonly NoteFromWork[] =>
      source.workId === null || source.workId === workId
        ? []
        : [{ workId: source.workId, memoryId: id, kind, text }],
    );
  return [...new Map(notes.map((note) => [`${note.workId} ${note.memoryId}`, note])).values()];
});

const small = Effect.fnUntraced(function* (view: WorkView) {
  const { runs, workflow } = view;
  const merged = runs.find(({ mergedAt }) => mergedAt !== null);
  const counts = merged ?? runs.at(-1);
  const work: ProjectWork = {
    workId: view.workId,
    goal: beginningOf(view.goal),
    workflow: runs.length > 0 || workflow === null ? null : smallDrawing(workflow),
    runs: runs.map(smallRun),
    merged: merged !== undefined,
    changesFiles: ((counts?.workflow ?? workflow)?.steps ?? []).some(changesFiles),
    proved: counts ? provedIn(counts) : [],
    result: counts ? resultOf(counts) : null,
    given: yield* givenTo(view),
  };
  return work;
});

/** What the page of a project shows of its work. It reads the database only for work that goes on. */
export const projectWork = Effect.fn("projectWork")(function* (input: {
  readonly projectId: string;
}) {
  const views = (yield* Live).worksOf(input.projectId);
  return { works: yield* Effect.forEach(views, small) };
});

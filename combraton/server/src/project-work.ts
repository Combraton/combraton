// The work of one project, small enough for its page: pictures without words, results and notes.
import { isWriter, type Step, stepsAfter, type Workflow } from "@combraton/drawing";
import type {
  NoteFromWork,
  ProjectWork,
  RunView,
  SmallDrawing,
  SmallRun,
  StepView,
  WorkView,
} from "@combraton/drawing/views";
import { type Memory, type MemoryError, ProjectMemory } from "@combraton/memory";
import * as Effect from "effect/Effect";

import { Live } from "./live.ts";
import { withoutAWord } from "./view.ts";
import { pathThatCounts } from "./work-view.ts";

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

const checksIn = ({ steps }: Pick<Workflow, "steps">) =>
  steps.filter(({ kind }) => kind === "check").length;

const provedIn = ({ workflow, steps }: RunView): ProjectWork["proved"] =>
  workflow.steps.flatMap((step) => {
    const isProved = steps.some(({ stepId, proved }) => stepId === step.id && proved);
    return step.kind === "check" && isProved ? [{ name: step.name, command: step.command }] : [];
  });

const endOf = ({ endedAt, endedOnFirstPath }: StepView) => endedAt ?? endedOnFirstPath ?? "";

/**
 * The agent whose words are the result: the one that stands last along the arrows, however many
 * reviews, checks and questions follow. Of some that ran beside each other, rather one that changed
 * files, and then the one that ended last.
 */
export function resultOf({
  workflow,
  steps,
}: Pick<RunView, "workflow" | "steps">): StepView | null {
  const told = workflow.steps.flatMap((step) => {
    const view = steps.find(({ stepId }) => stepId === step.id);
    const saysSomething = view?.state === "done" && view.line !== withoutAWord;
    return step.kind === "agent" && saysSomething ? [{ step, view }] : [];
  });
  const last = told.filter(({ step }) => {
    const after = stepsAfter(workflow, step.id);
    return !told.some((other) => after.has(other.step.id));
  });
  const writers = last.filter(({ step }) => isWriter(step));
  const [found] = (writers.length > 0 ? writers : last).toSorted((one, other) =>
    endOf(other.view).localeCompare(endOf(one.view)),
  );
  return found?.view ?? null;
}

const isOver = ({ state }: RunView) => state === "done" || state === "ended";

// A step that ran before there was a memory, or that is no agent's, has nothing kept for it.
const givenNothing = (error: MemoryError) =>
  (error.reason === "notFound"
    ? Effect.void
    : Effect.logWarning("What a step was given cannot be read", { error })
  ).pipe(Effect.as([]));

/** A note as its line in a brief: the words of the person alone, while they have not confirmed it. */
const asItWasTold = ({ confirmed, quote, text }: Memory) =>
  confirmed || quote === undefined ? { isPersons: false, text } : { isPersons: true, text: quote };

/** The notes of other work that the steps of this one were given, each once, the first one first. */
const givenTo = Effect.fnUntraced(function* ({ workId, projectId, runs }: WorkView) {
  const memory = yield* ProjectMemory;
  const rounds = runs
    .filter((run) => !isOver(run))
    .flatMap(({ runId, steps }) =>
      // `round` is the last one that began, also while the step waits for the next. What a second
      // path took over began none there: it was given to the first one, and that is not told twice.
      steps.flatMap(({ stepId, round: last }) =>
        Array.from({ length: last }, (_, index) => ({ runId, stepId, round: index + 1 })),
      ),
    );
  const packs = yield* Effect.forEach(rounds, (round) =>
    memory.show({ project: { id: projectId }, ...round }).pipe(
      Effect.map(({ items }) => items.map((item) => item.memory)),
      Effect.catch(givenNothing),
    ),
  );
  const notes = packs.flat().flatMap((memory): readonly NoteFromWork[] => {
    const { id, kind, source } = memory;
    if (source.workId === null || source.workId === workId) return [];
    return [{ workId: source.workId, memoryId: id, kind, ...asItWasTold(memory) }];
  });
  return [...new Map(notes.map((note) => [`${note.workId} ${note.memoryId}`, note])).values()];
});

const small = Effect.fnUntraced(function* (view: WorkView) {
  const { runs, workflow } = view;
  const counts = pathThatCounts(runs);
  const work: ProjectWork = {
    workId: view.workId,
    goal: beginningOf(view.goal),
    workflow: runs.length > 0 || workflow === null ? null : smallDrawing(workflow),
    runs: runs.map(smallRun),
    merged: runs.some(({ mergedAt }) => mergedAt !== null),
    changesFiles: ((counts?.workflow ?? workflow)?.steps ?? []).some(changesFiles),
    checks: checksIn(counts?.workflow ?? workflow ?? { steps: [] }),
    proved: counts ? provedIn(counts) : [],
    result: counts ? (resultOf(counts)?.line ?? null) : null,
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

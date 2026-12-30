// How the server answers about all runs of a piece of work. The runs of an example are its fourth one.
import { stepsBefore } from "@combraton/drawing";
import type { RunInList, RunView, StartPlace, WorkView } from "@combraton/drawing/views";

import { type Answers, fails } from "./lane.ts";
import { works } from "./works.ts";

const notHere = fails("No example has older runs yet.", "Look at another one.", "notNow");
const notFound = fails("This run is no longer here.", "Pick another one on the left.", "notFound");

const lastNumber = 4;

/** The newest run of an example, as the list has it. */
const inList = (work: WorkView): RunInList => ({
  number: lastNumber,
  paths: work.runs.map((run) => ({
    runId: run.runId,
    path: run.path,
    state: run.state,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    mergedAt: run.mergedAt,
    line: run.now,
    changes: run.mergedAt ? "inYourFolder" : run.folderRemoved ? "removed" : "notInYourFolder",
  })),
});

/** What another run of this example would be. `change` is what one example has of its own. */
export const toldAgain =
  (change: Partial<Awaited<ReturnType<NonNullable<Answers["toRunAgain"]>>>> = {}) =>
  ({ workId }: { readonly workId: string }) => {
    const work = works.get(workId);
    if (!work || work.runs.length === 0) return notFound();
    const { version, goal } = work;
    const told = { number: lastNumber + 1, version, goal, last: inList(work), outside: [] };
    return Promise.resolve({ ...told, ...change });
  };

// A step can be a start when everything that does not come after it was done.
function placeAt({ workflow, steps }: RunView, stepId: string): StartPlace {
  const before = stepsBefore(workflow);
  const isAgain = (id: string) => id === stepId || before.get(id)?.has(stepId) === true;
  const ids = workflow.steps.map(({ id }) => id);
  const kept = ids.filter((id) => !isAgain(id));
  const missing = steps.find((one) => kept.includes(one.stepId) && one.state !== "done");
  const filesFrom = steps.find((one) => one.stepId === stepId)?.startedAt;
  if (missing || !filesFrom) {
    return {
      stepId,
      canStart: false,
      why: "A step before it did not finish.",
      nextAction: "Pick a step that comes earlier.",
    };
  }
  return { stepId, canStart: true, kept, again: ids.filter(isAgain), filesFrom };
}

const startPlaces: NonNullable<Answers["startPlaces"]> = ({ runId }) => {
  const work = [...works.values()].find(({ runs }) => runs.some((run) => run.runId === runId));
  const run = work?.runs.find((one) => one.runId === runId);
  if (!work?.workflow || !run) return notFound();
  const places = run.steps.map(({ stepId }) => placeAt(run, stepId));
  const failed = run.steps.find(({ state }) => state === "failed")?.stepId;
  return Promise.resolve({
    number: lastNumber + 1,
    version: work.version,
    goal: work.goal,
    places,
    recommended: places.find((one) => one.canStart && one.stepId === failed)?.stepId ?? null,
  });
};

/** The calls about older runs, one more run, a copy and a schedule. */
export const moreRunsAnswers = {
  listRuns: () => Promise.resolve({ runs: [] }),
  showRun: () => Promise.resolve({ runs: [] }),
  toRunAgain: toldAgain(),
  runAgain: ({ workId }) => Promise.resolve({ runId: `${workId}-run-5` }),
  startPlaces,
  startFromStep: notHere,
  copyWork: notHere,
  toSchedule: notHere,
  saveSchedule: notHere,
  pauseSchedule: notHere,
  removeSchedule: notHere,
} satisfies Answers;

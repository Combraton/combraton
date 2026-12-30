// How the server answers about all runs of a piece of work. The runs of an example are its fourth one.
import { type Answers, fails } from "./lane.ts";
import { inList, placesIn } from "./told-of-runs.ts";
import { works } from "./works.ts";

const notHere = fails("No example has older runs yet.", "Look at another one.", "notNow");
const notFound = fails("This run is no longer here.", "Pick another one on the left.", "notFound");

const lastNumber = 4;

/** What another run of this example would be. `change` is what one example has of its own. */
export const toldAgain =
  (change: Partial<Awaited<ReturnType<NonNullable<Answers["toRunAgain"]>>>> = {}) =>
  ({ workId }: { readonly workId: string }) => {
    const work = works.get(workId);
    if (!work || work.runs.length === 0) return notFound();
    const { version, goal } = work;
    const last = inList(work.runs, lastNumber);
    const told = { number: lastNumber + 1, version, goal, last, outside: [] };
    return Promise.resolve({ ...told, ...change });
  };

const startPlaces: NonNullable<Answers["startPlaces"]> = ({ runId }) => {
  const work = [...works.values()].find(({ runs }) => runs.some((run) => run.runId === runId));
  const run = work?.runs.find((one) => one.runId === runId);
  return work && run ? Promise.resolve(placesIn(work, run, lastNumber + 1)) : notFound();
};

/** The calls about older runs, one more run, a copy and a schedule. */
export const moreRunsAnswers = {
  // The list of most examples has only the run that they show.
  listRuns: ({ workId }) => {
    const runs = works.get(workId)?.runs ?? [];
    return Promise.resolve({ runs: runs.length === 0 ? [] : [inList(runs, 1)] });
  },
  showRun: notFound,
  toRunAgain: toldAgain(),
  runAgain: ({ workId }) => Promise.resolve({ runId: `${workId}-run-5` }),
  startPlaces,
  startFromStep: ({ runId }) => Promise.resolve({ runId: `${runId}-next` }),
  copyWork: () => Promise.resolve({ workId: "copy" }),
  changeCopyGoal: () => Promise.resolve({}),
  toSchedule: notHere,
  saveSchedule: notHere,
  pauseSchedule: notHere,
  removeSchedule: notHere,
} satisfies Answers;

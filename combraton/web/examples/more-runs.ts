// How the server answers about all runs of a piece of work. No screen asks for these yet.
import { type Answers, fails } from "./lane.ts";

const notHere = fails("No example has older runs yet.", "Look at another one.", "notNow");

/** The calls about older runs, one more run, a copy and a schedule. */
export const moreRunsAnswers = {
  listRuns: () => Promise.resolve({ runs: [] }),
  showRun: () => Promise.resolve({ runs: [] }),
  toRunAgain: notHere,
  runAgain: notHere,
  startPlaces: notHere,
  startFromStep: notHere,
  copyWork: notHere,
  toSchedule: notHere,
  saveSchedule: notHere,
  pauseSchedule: notHere,
  removeSchedule: notHere,
} satisfies Answers;

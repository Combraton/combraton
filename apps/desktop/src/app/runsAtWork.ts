const runsAtWork = (count: number) =>
  count === 1 ? "1 run is at work." : `${count} runs are at work.`;
const they = (count: number) => (count === 1 ? "It goes" : "They go");

/** What the app says when its window is closed on work that is under way. */
export const closedWithRunsAtWork = (count: number) =>
  `${runsAtWork(count)} ${they(count)} on while the window is closed.`;

/** The one question before a quit, while work is under way. */
export const quitWithRunsAtWork = (count: number) =>
  `${runsAtWork(count)} ${they(count)} on when you open Combraton again.`;

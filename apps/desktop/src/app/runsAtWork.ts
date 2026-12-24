const runsAtWork = (count: number) =>
  count === 1 ? "1 run is at work." : `${count} runs are at work.`;
const they = (count: number) => (count === 1 ? "It goes" : "They go");

/** What the app says when its window is closed on work that is under way. */
export const closedWithRunsAtWork = (count: number) =>
  `${runsAtWork(count)} ${they(count)} on while the window is closed.`;

/**
 * The one question before a quit, while work is under way. A quit takes back what an agent asks
 * permission for, so a run may wait paused afterwards.
 */
export const quitWithRunsAtWork = (count: number) =>
  count === 1
    ? `${runsAtWork(count)} Quitting stops it. When you open Combraton again, it goes on or asks you to continue.`
    : `${runsAtWork(count)} Quitting stops them. When you open Combraton again, they go on or ask you to continue.`;

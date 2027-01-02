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

/** What a quit means for schedules that are on: what will not start, and that nothing makes up for it. */
export const quitWithSchedules = (count: number): readonly [string, string] =>
  count === 1
    ? ["1 schedule will not start while Combraton is closed.", "What it misses is not made up for."]
    : [
        `${count} schedules will not start while Combraton is closed.`,
        "What they miss is not made up for.",
      ];

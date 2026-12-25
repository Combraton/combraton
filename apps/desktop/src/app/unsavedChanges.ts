import { quitWithRunsAtWork } from "./runsAtWork.ts";

/**
 * The question before a page with unsaved changes is loaded again or left. The page says only that
 * something is unsaved, not what. Enter and Escape stay.
 */
export const leaveQuestion = {
  type: "question" as const,
  message: "Your last changes on this page are not saved.",
  buttons: ["Leave without saving", "Stay"],
  defaultId: 1,
  cancelId: 1,
};

/**
 * The one question before a quit, for runs at work, unsaved changes, or both. Enter quits only when
 * nothing would be lost.
 */
export const quitQuestion = (atWork: number, unsaved: boolean) => ({
  type: "question" as const,
  ...(unsaved
    ? {
        message: "Your last changes in Combraton are not saved.",
        ...(atWork > 0 ? { detail: quitWithRunsAtWork(atWork) } : {}),
        buttons: ["Quit without saving", "Cancel"],
        defaultId: 1,
      }
    : { message: quitWithRunsAtWork(atWork), buttons: ["Quit", "Cancel"], defaultId: 0 }),
  cancelId: 1,
});

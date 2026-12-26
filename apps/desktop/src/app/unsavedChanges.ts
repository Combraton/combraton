import { quitWithRunsAtWork } from "./runsAtWork.ts";

// Up to three places by name. One without a name is only counted.
function notSaved(places: readonly string[]): string {
  const named = places.filter((place) => place !== "").slice(0, 3);
  if (named.length === 0) return "Your last changes are not saved.";
  const more = places.length - named.length;
  const all = more > 0 ? [...named, `${more} more`] : named;
  const said = [all.slice(0, -1).join(", "), ...all.slice(-1)].filter(Boolean).join(" and ");
  return `Not saved yet: ${said}${/[.!?…]$/u.test(said) ? "" : "."}`;
}

/**
 * The question before the page is loaded again or left, with the places that the page named. Enter
 * and Escape stay.
 */
export const leaveQuestion = (places: readonly string[]) => ({
  type: "question" as const,
  message: notSaved(places),
  buttons: ["Leave without saving", "Stay"],
  defaultId: 1,
  cancelId: 1,
});

/**
 * The one question before a quit, for runs at work, unsaved changes, or both. Enter quits only when
 * nothing would be lost.
 */
export const quitQuestion = (atWork: number, places: readonly string[]) => ({
  type: "question" as const,
  ...(places.length > 0
    ? {
        message: notSaved(places),
        ...(atWork > 0 ? { detail: quitWithRunsAtWork(atWork) } : {}),
        buttons: ["Quit without saving", "Cancel"],
        defaultId: 1,
      }
    : { message: quitWithRunsAtWork(atWork), buttons: ["Quit", "Cancel"], defaultId: 0 }),
  cancelId: 1,
});

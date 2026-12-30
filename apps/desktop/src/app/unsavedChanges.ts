import type { DesktopWorkCounts } from "./DesktopState.ts";
import { quitWithRunsAtWork, quitWithSchedules } from "./runsAtWork.ts";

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

type Counts = Pick<DesktopWorkCounts, "atWork" | "scheduled">;

/** Whether a quit would lose, stop or hold back anything that the person should hear of first. */
export const needsQuitQuestion = ({ atWork, scheduled }: Counts, places: readonly string[]) =>
  atWork > 0 || scheduled > 0 || places.length > 0;

/**
 * The one question before a quit, for unsaved changes, runs at work, schedules that are on, or all of
 * them. Enter quits only when nothing would be lost.
 */
export function quitQuestion({ atWork, scheduled }: Counts, places: readonly string[]) {
  const [closed, missed] = quitWithSchedules(scheduled);
  const isUnsaved = places.length > 0;
  const said = [
    ...(isUnsaved ? [notSaved(places)] : []),
    ...(atWork > 0 ? [quitWithRunsAtWork(atWork)] : []),
  ];
  // Alone, its first sentence is the question. Below another one it is a line of its own.
  const schedules =
    scheduled === 0 ? [] : said.length === 0 ? [closed, missed] : [`${closed} ${missed}`];
  const [message = "", ...details] = [...said, ...schedules];
  return {
    type: "question" as const,
    message,
    ...(details.length > 0 && { detail: details.join("\n") }),
    buttons: [isUnsaved ? "Quit without saving" : "Quit", "Cancel"],
    defaultId: isUnsaved ? 1 : 0,
    cancelId: 1,
  };
}

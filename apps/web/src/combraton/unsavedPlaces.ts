// For tests: what the page says of the places that hold something unsaved.
import { watchUnsaved } from "@combraton/web";

/** Where something is unsaved now, as the desktop app hears it. */
export const places = () => {
  let now: readonly string[] = [];
  watchUnsaved((next) => (now = next))();
  return now;
};

/** Whether the browser would ask before it closes or reloads the page. */
export const isHeldBack = () =>
  !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

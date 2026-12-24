// The browser asks before it closes or reloads a page that still holds something of the person's.
import { useEffect } from "react";

/** Makes the browser ask before the page is closed, until the returned function is called. */
export function warnBeforeClose(): () => void {
  if (typeof window === "undefined") return () => {};
  // Each caller gets its own listener, so that one letting go does not let go for all.
  const listener = (event: Event) => event.preventDefault();
  window.addEventListener("beforeunload", listener);
  return () => window.removeEventListener("beforeunload", listener);
}

/** The same, for as long as `active` holds and the screen is there. */
export function useWarnBeforeClose(active: boolean): void {
  useEffect(() => (active ? warnBeforeClose() : undefined), [active]);
}

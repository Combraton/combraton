// The browser asks before it closes or reloads a page that still holds something of the person's.
import { useEffect } from "react";

const holding = new Set<(event: Event) => void>();
const watching = new Set<(unsaved: boolean) => void>();
const tell = () => watching.forEach((watcher) => watcher(holding.size > 0));

/**
 * Tells whether a page holds something unsaved, now and at each change. It is for an app around the
 * page, which must ask before it quits: a page that is thrown away is never asked itself.
 */
export function watchUnsaved(watcher: (unsaved: boolean) => void): () => void {
  watching.add(watcher);
  watcher(holding.size > 0);
  return () => void watching.delete(watcher);
}

/** Makes the browser ask before the page is closed, until the returned function is called. */
export function warnBeforeClose(): () => void {
  if (typeof window === "undefined") return () => {};
  // Each caller gets its own listener, so that one letting go does not let go for all.
  const listener = (event: Event) => event.preventDefault();
  window.addEventListener("beforeunload", listener);
  holding.add(listener);
  if (holding.size === 1) tell();
  return () => {
    window.removeEventListener("beforeunload", listener);
    if (holding.delete(listener) && holding.size === 0) tell();
  };
}

/** The same, for as long as `active` holds and the screen is there. */
export function useWarnBeforeClose(active: boolean): void {
  useEffect(() => (active ? warnBeforeClose() : undefined), [active]);
}

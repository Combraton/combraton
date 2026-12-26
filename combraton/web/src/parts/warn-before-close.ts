// The browser asks before it closes or reloads a page that still holds something of the person's.
import { useEffect } from "react";

const holding = new Map<(event: Event) => void, string>();
const watching = new Set<(places: readonly string[]) => void>();
const placesNow = () => [...new Set(holding.values())];
const tell = () => watching.forEach((watcher) => watcher(placesNow()));

/**
 * Tells where something is unsaved, now and at each change: each place once, and "" for one without
 * a name. It is for an app around the page, which must ask before it throws the page away.
 */
export function watchUnsaved(watcher: (places: readonly string[]) => void): () => void {
  watching.add(watcher);
  watcher(placesNow());
  return () => void watching.delete(watcher);
}

/**
 * Makes the browser ask before the page is closed, until the returned function is called. `place`
 * says where the person finds it, in the words of the screen: "Before a run in Fernpost".
 */
export function warnBeforeClose(place = ""): () => void {
  if (typeof window === "undefined") return () => {};
  // Each caller gets its own listener, so that one letting go does not let go for all.
  const listener = (event: Event) => event.preventDefault();
  window.addEventListener("beforeunload", listener);
  holding.set(listener, place);
  tell();
  return () => {
    window.removeEventListener("beforeunload", listener);
    if (holding.delete(listener)) tell();
  };
}

/** The same, for as long as `active` holds and the screen is there. */
export function useWarnBeforeClose(active: boolean, place?: string): void {
  useEffect(() => (active ? warnBeforeClose(place) : undefined), [active, place]);
}

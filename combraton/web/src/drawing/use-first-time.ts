// Whether the person has opened a step of a drawing on this computer before. Until then a hint says how.
import { useEffect, useSyncExternalStore } from "react";

const key = "combraton.opened-a-step";
const told = new Set<() => void>();

// Set when the browser can not keep it. Then it holds until the page is loaded anew.
let isKeptHere = false;

// Where the browser lets nothing be read the hint stays away: it would come back every time.
function hasOpened(): boolean {
  if (isKeptHere) return true;
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return true;
  }
}

function keepIt() {
  try {
    localStorage.setItem(key, "yes");
  } catch {
    isKeptHere = true;
  }
  for (const tell of told) tell();
}

const listen = (tell: () => void) => {
  told.add(tell);
  // Another window of the app tells it this way.
  window.addEventListener("storage", tell);
  return () => {
    told.delete(tell);
    window.removeEventListener("storage", tell);
  };
};

/** True until the person opens a step for the first time. `isOpen` says that one is open now. */
export function useFirstTime(isOpen: boolean): boolean {
  const isKnown = useSyncExternalStore(listen, hasOpened, () => true);
  useEffect(() => {
    if (isOpen && !hasOpened()) keepIt();
  }, [isOpen]);
  return !isKnown && !isOpen;
}

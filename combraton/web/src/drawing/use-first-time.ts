// Whether the person has opened a step of a drawing on this computer before. Until then a hint says how.
import { useEffect, useSyncExternalStore } from "react";

const key = "combraton.opened-a-step";
const told = new Set<() => void>();

// Where the browser keeps nothing the hint stays away: it would come back every time.
function hasOpened(): boolean {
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
    return;
  }
  for (const tell of told) tell();
}

const listen = (tell: () => void) => {
  told.add(tell);
  return () => void told.delete(tell);
};

/** True until the person opens a step for the first time. `isOpen` says that one is open now. */
export function useFirstTime(isOpen: boolean): boolean {
  const isKnown = useSyncExternalStore(listen, hasOpened, () => true);
  useEffect(() => {
    if (isOpen && !hasOpened()) keepIt();
  }, [isOpen]);
  return !isKnown && !isOpen;
}

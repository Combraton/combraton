// Whether the person has hidden the panel of the whole workflow in this browser.
import { useSyncExternalStore } from "react";

const key = "combraton.workflow-panel";
const told = new Set<() => void>();

// What counts when the browser keeps nothing. Then it holds until the page is loaded anew.
let keptHere = false;

function isHidden(): boolean {
  try {
    return localStorage.getItem(key) === "hidden";
  } catch {
    return keptHere;
  }
}

/** Hides the panel of the whole workflow, or shows it again, on every page from now on. */
export function setHidden(hidden: boolean): void {
  keptHere = hidden;
  try {
    if (hidden) localStorage.setItem(key, "hidden");
    else localStorage.removeItem(key);
  } catch {
    // Full or forbidden: it holds for as long as the page is open.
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

/** Whether it is hidden now. */
export const useHidden = (): boolean => useSyncExternalStore(listen, isHidden, () => false);

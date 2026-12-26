// What a screen says, and holds back, while the server does not have what the page shows.
import * as Equal from "effect/Equal";

import type { Edits } from "./drawing-store.ts";

/** Whether the server does not have what the page shows. */
export const isUnsaved = ({ mine, theirs, saving, both, failed }: Edits) =>
  saving || failed !== null || both.length > 0 || (mine !== null && !Equal.equals(mine, theirs));

/** What is said about saving. */
export function savedWord(edits: Edits): "Saving…" | "Saved." | "Not saved yet." | null {
  if (edits.saving) return "Saving…";
  if (isUnsaved(edits)) return "Not saved yet.";
  return edits.saved ? "Saved." : null;
}

/** Why nothing may act on the drawing that the server has, or `null` when it is the one shown. */
export function whyNotSent(edits: Edits): string | null {
  if (edits.both.length > 0) {
    return "Something was also changed elsewhere. Say first which text stays.";
  }
  return isUnsaved(edits) ? "Your last change is not saved yet." : null;
}

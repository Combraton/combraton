import type { WorkView } from "@combraton/drawing/views";

import { Strip } from "../bars/strip.tsx";
import { Notices } from "./notices.tsx";
import { SaveLine } from "./save-line.tsx";
import { isUnsaved } from "./saving-words.ts";
import { useDrawingEdits } from "./use-drawing-edits.ts";

/**
 * Over a drawing that can no longer be changed here, as when another window pressed Run: what of
 * the person's is not saved yet, and what there is to decide.
 */
export function LeftUnsaved({ work }: { readonly work: WorkView }) {
  const edits = useDrawingEdits(work);
  if (!isUnsaved(edits)) return null;
  return (
    <section aria-label="Changes that are not saved" className="flex">
      <Strip>
        <div className="flex flex-col gap-1 py-1.5">
          <Notices edits={edits} />
          <SaveLine edits={edits} className="empty:hidden" />
        </div>
      </Strip>
    </section>
  );
}

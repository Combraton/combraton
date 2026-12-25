// The two buttons beside the strip of a draft: its own words, and a template made of it.
import type { WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import type { Drawing, DrawingStore, Edits } from "../edit/drawing-store.ts";
import { DrawingWords } from "../edit/drawing-words.tsx";
import { Button } from "../parts/button.tsx";
import { SaveAsTemplate } from "./save-as-template.tsx";

/** What a person can do with the whole draft: name and describe it, and keep it as a template. */
export function DraftActions({
  work,
  drawing,
  edits,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly edits: Edits & { readonly store: DrawingStore };
}) {
  const [naming, setNaming] = useState(false);
  return (
    // On the colour of the ground, because the buttons let a card under them through in dark.
    <div className="flex max-w-full shrink-0 flex-wrap gap-1.5 rounded-(--control-radius) bg-ground">
      <Button size="small" title="Change the name and the summary" onClick={() => setNaming(true)}>
        Name and summary
      </Button>
      <SaveAsTemplate projectId={work.projectId} workflow={drawing.workflow} />
      {naming ? (
        <DrawingWords drawing={drawing} edits={edits} onClose={() => setNaming(false)} />
      ) : null}
    </div>
  );
}

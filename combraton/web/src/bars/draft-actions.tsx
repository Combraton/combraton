// The buttons beside the strip of a draft: its own words, another goal, and a template made of it.
import type { WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { filled } from "../drawing/words.ts";
import type { Drawing, DrawingStore, Edits } from "../edit/drawing-store.ts";
import { DrawingWords } from "../edit/drawing-words.tsx";
import { Notices } from "../edit/notices.tsx";
import { Button } from "../parts/button.tsx";
import { ChangeGoal } from "./change-goal.tsx";
import { ReadGoal } from "./goal-line.tsx";
import { SaveAsTemplate } from "./save-as-template.tsx";

/**
 * What a person can do with the whole draft: name and describe it, say another goal, and keep it as a
 * template. Over a narrow drawing they are one row with "Read the goal".
 */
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
  const { workflow, values } = drawing;
  const summary = filled(workflow.summary, workflow, values);
  return (
    <div className="pointer-events-none! flex max-w-full shrink-0 basis-full *:pointer-events-auto @5xl:basis-auto">
      {/* On the colour of the ground, because the buttons let a card under them through in dark. */}
      <div className="flex max-w-full flex-wrap items-center gap-1.5 rounded-(--control-radius) bg-ground">
        <Button
          size="small"
          title="Change the name and the summary"
          onClick={() => setNaming(true)}
        >
          Name and summary
        </Button>
        <ChangeGoal work={work} edits={edits} />
        <SaveAsTemplate projectId={work.projectId} workflow={drawing.workflow} />
        <div className="px-1.5 text-[0.8125rem] text-muted-foreground @5xl:hidden">
          <ReadGoal goal={work.goal} summary={summary} />
        </div>
      </div>
      {naming ? (
        <DrawingWords
          drawing={drawing}
          store={edits.store}
          notices={<Notices edits={edits} />}
          onClose={() => setNaming(false)}
        />
      ) : null}
    </div>
  );
}

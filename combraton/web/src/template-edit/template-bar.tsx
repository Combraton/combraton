// The bar under a template: what adds a step, what is in it, "Cancel" and "Save template".
import type { Problem } from "@combraton/drawing";
import type { ReactNode } from "react";

import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { countsOf } from "../bars/run-words.ts";
import { History } from "../edit/history.tsx";
import { Button } from "../parts/button.tsx";
import type { TemplateEdits, TemplateStore } from "./template-store.ts";
import type { Saving } from "./use-save-template.ts";

// Where it goes when it is saved, or why it cannot be saved.
function aboutSaving(
  { from, saved, share, elsewhere }: TemplateEdits,
  problems: readonly Problem[],
) {
  const [first, ...more] = problems.filter(({ level }) => level === "mustFix");
  if (first) {
    const others = more.length > 0 ? ` And ${more.length} more to mend.` : "";
    return { isOff: true, words: `Save is off. ${first.text}${others}` };
  }
  if (elsewhere?.is === "broken") {
    return { isOff: true, words: "Save is off. The file of this template is broken." };
  }
  if (elsewhere) return { isOff: true, words: "Save is off. Say first which one stays." };
  if (from === "builtIn") {
    return { isOff: false, words: "Saved as your own copy. The built-in one stays as it is." };
  }
  if (from === "project" && !share) {
    return { isOff: false, words: "Saved only for you. The file in the project stays." };
  }
  if (from === "project" && saved) {
    return { isOff: false, words: `Shared with this project, as ${saved.templateId}` };
  }
  return { isOff: false, words: null };
}

function Words({ edits, problems }: Pick<BarProps, "edits" | "problems">) {
  const { isOff, words } = aboutSaving(edits, problems);
  return (
    <>
      <p className={barTitle}>{countsOf(edits.mine.workflow, null)}</p>
      <p id="about-saving" className={`empty:hidden ${isOff ? "text-foreground" : barLine}`}>
        {words}
      </p>
      <p role="status" className="empty:hidden text-foreground">
        {edits.wentOn ? "Saved. What you changed since then is not saved yet." : null}
      </p>
    </>
  );
}

interface BarProps {
  readonly edits: TemplateEdits;
  readonly store: TemplateStore;
  readonly problems: readonly Problem[];
  readonly saving: Saving;
  /** The buttons that add a step. */
  readonly tools: ReactNode;
  /** What was just done to the drawing, with the way back. */
  readonly said: ReactNode;
  readonly isStepOpen: boolean;
}

/** The bar under a template that is being changed. */
export function TemplateBar({ edits, store, problems, saving, tools, said, isStepOpen }: BarProps) {
  const back = (
    // A panel that lies over the bar has them itself.
    <div key="back" className={isStepOpen ? "@max-[860px]/work:hidden" : undefined}>
      <History edits={{ ...edits, store }} />
    </div>
  );
  return (
    <Bar tools={[tools, back]} above={said} words={<Words edits={edits} problems={problems} />}>
      {/* Side by side while there is room: the words beside them break first. */}
      <div className="flex flex-wrap justify-end gap-2 @lg:min-w-max">
        <Button onClick={saving.cancel}>Cancel</Button>
        <Button
          look="main"
          aria-describedby="about-saving"
          aria-disabled={saving.busy}
          disabled={aboutSaving(edits, problems).isOff}
          onClick={saving.save}
        >
          {saving.busy ? "Saving…" : "Save template"}
        </Button>
      </div>
    </Bar>
  );
}

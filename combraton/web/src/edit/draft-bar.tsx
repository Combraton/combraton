import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import type { WorkPlace } from "../host.ts";
import { BlankAnswers } from "./blank-answers.tsx";
import { ChangeInWords } from "./change-in-words.tsx";
import { problemsBeforeRun } from "./checks.ts";
import type { DrawingStore, Edits } from "./drawing-store.ts";
import { History } from "./history.tsx";
import { Notices } from "./notices.tsx";
import { ProblemList } from "./problem-list.tsx";
import { useDrawingEdits } from "./use-drawing-edits.ts";

// What the person is to do first gets the keyboard: an empty answer, or else the first problem.
function useFirstProblemFocused() {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    // Never taken away from somebody who is busy somewhere else.
    if (document.activeElement !== document.body) return;
    const first =
      bar.current?.querySelector<HTMLElement>("[data-needs-answer]") ??
      bar.current?.querySelector<HTMLElement>("ul button");
    first?.focus();
  }, []);
  return bar;
}

// What the last change did, with the way back. The panel of a step says this itself while it is open.
function LastChange({ edits }: { readonly edits: Edits & { readonly store: DrawingStore } }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="min-w-0 flex-1 basis-60 text-sm">
          {edits.said ? (
            <span className="font-medium">{edits.said}</span>
          ) : (
            <span className="text-muted-foreground">
              Click a step in the drawing to change it, or to add a step after it.
            </span>
          )}
        </p>
        <History edits={edits} />
      </div>
      <Notices edits={edits} />
    </>
  );
}

/** The changes a person can make to the drawing as a whole, and what is wrong with it. */
export function DraftBar({
  work,
  openId,
  onPlace,
}: {
  readonly work: WorkView;
  readonly openId: string | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const edits = useDrawingEdits(work);
  const bar = useFirstProblemFocused();
  const { drawing, store } = edits;
  if (!drawing) return null;
  const problems = problemsBeforeRun(drawing);
  const broken = problems.filter(({ level }) => level === "mustFix").length;
  return (
    <section
      ref={bar}
      aria-label="Change the drawing"
      className="flex flex-col gap-2.5 rounded-xl border bg-card p-3 text-card-foreground"
    >
      <ChangeInWords work={work} drawing={drawing} store={store} busy={edits.saving} />
      {openId === null ? <LastChange edits={edits} /> : null}
      {broken > 0 ? (
        <p className="text-sm font-semibold text-destructive-foreground">
          {broken === 1 ? "1 thing" : `${broken} things`} to fix before it can run.
        </p>
      ) : null}
      <ProblemList
        drawing={drawing}
        problems={problems}
        store={store}
        onOpen={(stepId) => onPlace({ stepId })}
      />
      <BlankAnswers drawing={drawing} store={store} />
    </section>
  );
}

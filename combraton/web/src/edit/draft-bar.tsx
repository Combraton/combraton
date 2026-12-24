import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import type { WorkPlace } from "../host.ts";
import { BlankAnswers } from "./blank-answers.tsx";
import { ChangeInWords } from "./change-in-words.tsx";
import { problemsBeforeRun } from "./checks.ts";
import { DrawingWords } from "./drawing-words.tsx";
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

// What the last change did, or how to make one, on one quiet line.
function Said({ said }: { readonly said: string | null }) {
  return (
    <p role="status" className="min-w-0 flex-1 basis-60 text-xs">
      {said ? (
        <span className="font-medium">{said}</span>
      ) : (
        <span className="text-muted-foreground">
          Click a step in the drawing to change it, or to add a step after it.
        </span>
      )}
    </p>
  );
}

/**
 * The changes a person can make to the drawing as a whole, and what is wrong with it. It stays low,
 * so that a small drawing fits the screen. An open step panel has its own undo and notices.
 */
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
  const alone = openId === null;
  return (
    <section ref={bar} aria-label="Change the drawing" className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-80">
          <ChangeInWords work={work} drawing={drawing} store={store} busy={edits.saving} />
        </div>
        {alone ? <History edits={edits} /> : null}
      </div>
      {alone ? <Notices edits={edits} /> : null}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <Said said={alone ? edits.said : null} />
        <DrawingWords drawing={drawing} store={store} />
      </div>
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

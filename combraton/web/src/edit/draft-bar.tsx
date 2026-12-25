import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import type { WorkPlace } from "../host.ts";
import { CommandList } from "../parts/command-list.tsx";
import { BlankAnswers } from "./blank-answers.tsx";
import { ChangeInWords } from "./change-in-words.tsx";
import { everyProblem, whyNotAsk } from "./checks.ts";
import type { Drawing, DrawingStore } from "./drawing-store.ts";
import { DrawingWords } from "./drawing-words.tsx";
import { History } from "./history.tsx";
import { Notices } from "./notices.tsx";
import { ProblemList } from "./problem-list.tsx";
import { SaveLine } from "./save-line.tsx";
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

// What keeps the drawing from running, and what is worth a look.
function ToFix({
  work,
  drawing,
  store,
  onPlace,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const problems = everyProblem(work, drawing);
  const broken = problems.filter(({ level }) => level === "mustFix").length;
  return (
    <>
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
    </>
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
  const alone = openId === null;
  return (
    <section
      ref={bar}
      aria-label="Change the drawing"
      className="flex flex-col gap-1"
      onBlur={store.leaveField}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-80">
          <ChangeInWords
            work={work}
            drawing={drawing}
            store={store}
            held={whyNotAsk(edits, drawing)}
          />
        </div>
        {alone ? <History edits={edits} /> : null}
      </div>
      <CommandList workflow={drawing.workflow} values={drawing.values} unseenOnly />
      {alone ? <Notices edits={edits} /> : null}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        {alone ? <SaveLine edits={edits} className="text-xs empty:hidden" /> : null}
        <p className="min-w-0 flex-1 basis-52 text-xs">
          Click a step in the drawing to change it, or to add a step after it.
        </p>
        <DrawingWords drawing={drawing} store={store} />
      </div>
      <ToFix work={work} drawing={drawing} store={store} onPlace={onPlace} />
      <BlankAnswers drawing={drawing} store={store} />
    </section>
  );
}

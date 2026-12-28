import type { CallError, WorkView } from "@combraton/drawing/views";
import { useEffect, useRef } from "react";

import { DraftActions } from "../bars/draft-actions.tsx";
import { StripCommands } from "../bars/commands-to-read.tsx";
import { DraftRules, HintsInFull } from "../bars/draft-rules.tsx";
import { sortProblems, toFixWords } from "../bars/rule-list.ts";
import { Strip, stripRow } from "../bars/strip.tsx";
import type { WorkPlace } from "../host.ts";
import { BlankAnswers } from "./blank-answers.tsx";
import { ChangeInWords } from "./change-in-words.tsx";
import { everyProblem, whyNotAsk } from "./checks.ts";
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
    // No further than needed, so that the first line of the strip stays in sight.
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: "nearest" });
  }, []);
  return bar;
}

interface DraftBarProps {
  readonly work: WorkView;
  readonly openId: string | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onProblem: (problem: CallError | null) => void;
}

/**
 * The strip over a draft: what the checker says, how to mend it, and how to change the drawing in
 * words. Below that what is still open. An open step panel has its own notices.
 */
export function DraftBar({ work, openId, onPlace, onProblem }: DraftBarProps) {
  const edits = useDrawingEdits(work);
  const bar = useFirstProblemFocused();
  const { drawing, store } = edits;
  if (!drawing) return null;
  const alone = openId === null;
  const problems = everyProblem(work, drawing);
  const { broken, missing } = sortProblems(problems, drawing);
  const open = (stepId: string) => onPlace({ stepId });
  const list = { drawing, problems: broken, store, onOpen: open };
  return (
    <section
      ref={bar}
      aria-label="Change the drawing"
      className="pointer-events-none! flex flex-wrap items-start gap-x-3.5 gap-y-1.5 *:pointer-events-auto @5xl:flex-nowrap"
      onBlur={store.leaveField}
    >
      <Strip edge={broken.length > 0 ? "bad" : "quiet"}>
        <div className={stripRow}>
          <DraftRules {...{ work, edits, drawing, problems, alone }} />
          {broken.length === 1 ? <ProblemList {...list} /> : null}
          <ChangeInWords
            {...{ work, drawing, store, onProblem }}
            held={whyNotAsk(edits, drawing)}
          />
        </div>
        {work.oldDraftStays ? <p className="py-1.5">{work.oldDraftStays}</p> : null}
        {/* What will run comes before everything else that there is to say. */}
        <StripCommands workflow={drawing.workflow} values={drawing.values} />
        <div className="py-1.5 empty:hidden">
          <HintsInFull problems={problems} />
        </div>
        {broken.length > 1 ? <ProblemList {...list} /> : null}
        <div className="py-1.5 empty:hidden">{alone ? <Notices edits={edits} /> : null}</div>
        {drawing.workflow.blanks.length === 0 ? null : (
          <div>
            {/* Where something is broken, that line counts the missing answers too. */}
            {missing.length > 0 && broken.length === 0 ? (
              <p className="pt-2 font-semibold">{toFixWords(missing.length)}</p>
            ) : null}
            <BlankAnswers drawing={drawing} store={store} onOpen={open} />
          </div>
        )}
      </Strip>
      <DraftActions work={work} drawing={drawing} edits={edits} />
    </section>
  );
}

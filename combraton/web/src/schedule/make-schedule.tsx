// "Make a schedule": when it starts, what it runs, and the button that switches it on. That press is a
// yes to commands which later run without the person.
import type { WorkView } from "@combraton/drawing/views";
import { ClockIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { SheetLine } from "../frame/step-sheet.tsx";
import { useHost } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { unsavedMark } from "../work/keeps-words.ts";
import { panelPlace } from "../work/side-panel.tsx";
import { AgreedParts } from "./agreed-parts.tsx";
import { sentenceKey } from "./agreement.ts";
import { jumpNote, openWords, zoneWords } from "./schedule-words.ts";
import { type MakeScheduleState, useMakeSchedule } from "./use-make-schedule.ts";
import { LongestTime, WhenFields } from "./when-fields.tsx";

/** What the page is called: of a work that has a schedule it changes that one. */
export const scheduleTitle = ({ schedule }: WorkView) =>
  schedule === undefined ? "Make a schedule" : "Change the schedule";

function Head({ work }: { readonly work: WorkView }) {
  const title = useRef<HTMLHeadingElement>(null);
  // The button that led here is gone, and the keyboard goes on from the title.
  useLayoutEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <header className="flex shrink-0 items-center gap-2.75 border-b px-4.5 py-3.25">
      <span
        aria-hidden
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-foreground text-card"
      >
        <DrawingIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2
          ref={title}
          tabIndex={-1}
          className="rounded-sm text-[1.0625rem] leading-5.5 font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {scheduleTitle(work)}
        </h2>
        <p className="text-[0.8125rem] leading-4.5 wrap-anywhere text-muted-foreground">
          For “{work.title}”
        </p>
      </div>
    </header>
  );
}

// All of it in one sentence, with the next time as the server counts it.
function InOneSentence({ state }: { readonly state: MakeScheduleState }) {
  const { runsIn } = useHost();
  const { sentence, shown, isNow } = state;
  if (sentence === null) return null;
  const jump = isNow && shown ? jumpNote(shown.times, shown.nextAt, shown.zone) : null;
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-foreground bg-card px-3.75 py-3.25">
      <div data-agreed={sentenceKey}>
        <p
          data-words
          tabIndex={-1}
          className="rounded-sm text-[0.9375rem] leading-5.5 font-semibold text-pretty outline-none focus:ring-2 focus:ring-ring"
        >
          {sentence}
        </p>
      </div>
      <p className="text-[0.8125rem] leading-4.75 text-soft">
        {jump === null ? null : `${jump} `}
        {openWords(runsIn)} The schedule never merges and never answers for you. A result waits in
        the list of runs, and a question waits in “Needs you”. While a run is still open, the next
        times are skipped and counted.
      </p>
    </div>
  );
}

// Why the server cannot say what would run, with the question that it is waiting for, if there is one.
function WhyNot({ work, state }: { readonly work: WorkView; readonly state: MakeScheduleState }) {
  const [isOpen, setOpen] = useState(false);
  const { problem, askAgain } = state;
  if (problem === null) return null;
  return (
    <>
      <ProblemNote problem={problem}>
        {problem.reason === "setupNeeded" ? (
          <Button size="small" onClick={() => setOpen(true)}>
            Answer it now
          </Button>
        ) : null}
      </ProblemNote>
      {isOpen ? (
        <SetupQuestion
          projectId={work.projectId}
          saves="Save"
          onDone={() => {
            setOpen(false);
            askAgain();
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function Foot({
  work,
  state,
  onBack,
}: {
  readonly work: WorkView;
  readonly state: MakeScheduleState;
  readonly onBack: () => void;
}) {
  const { off, isSwitching, isRead, asked, refused, press } = state;
  const isOn = work.schedule?.paused === null;
  return (
    <section
      ref={keepKeyboard}
      tabIndex={-1}
      aria-label="Before it is switched on"
      className={`flex max-h-[50dvh] shrink-0 flex-wrap items-center gap-2 overflow-auto border-t bg-card px-4.5 py-3 outline-none ${breakButtons}`}
    >
      {refused ? (
        <div className="w-full">
          <ProblemNote problem={refused} />
        </div>
      ) : null}
      <div id="why-no-schedule" role="status" className="w-full text-[0.8125rem] empty:hidden">
        {isSwitching ? "Waiting for Combraton to switch it on…" : (off ?? asked)}
      </div>
      <Button
        look="main"
        size="big"
        disabled={off !== null}
        aria-disabled={isSwitching}
        aria-describedby="why-no-schedule"
        // Whether the next press switches it on.
        data-starts={isRead && off === null && !isSwitching}
        // The second click of a double click is no yes of its own.
        onClick={({ detail }) => (detail > 1 ? undefined : press())}
      >
        <ClockIcon aria-hidden />
        {isOn ? "Save the schedule" : "Switch on the schedule"}
      </Button>
      <Button className="min-h-10.5" onClick={onBack}>
        Cancel
      </Button>
    </section>
  );
}

/** The page in the panel. It leads back to the Plan, also once the schedule is on. */
export function MakeSchedule({
  work,
  onBack,
  onDrawing,
}: {
  readonly work: WorkView;
  readonly onBack: () => void;
  /** Leads to the drawing where the panel lies over it, or `null` beside it. */
  readonly onDrawing: (() => void) | null;
}) {
  const { PanelRoom } = useHost();
  const state = useMakeSchedule(work, onBack);
  const { when, change, minutes, changeMinutes, isChanged, shown, first, now } = state;
  return (
    <aside aria-label={scheduleTitle(work)} className={`${panelPlace} bg-card`}>
      <PanelRoom isNarrow={false} />
      <SheetLine label="Back to Plan" onBack={onBack} onDrawing={onDrawing} />
      <div className="flex min-h-0 flex-1 flex-col overflow-auto border-t">
        <Head work={work} />
        <div
          {...unsavedMark(isChanged)}
          className="flex flex-1 flex-col gap-4.25 bg-background px-4.5 py-4"
        >
          {state.isChangedElsewhere ? (
            <p
              role="status"
              className="rounded-lg border border-warning bg-warning/10 px-3 py-2 text-[0.8125rem]"
            >
              This workflow’s schedule was changed in another window. What stands here takes its
              place when you switch it on.
            </p>
          ) : null}
          <WhenFields {...{ when, change }} zone={shown ? zoneWords(shown.zone, now) : ""} />
          <LongestTime minutes={minutes} change={changeMinutes} />
          <WhyNot {...{ work, state }} />
          {shown && first ? <AgreedParts {...{ work, first }} agree={shown.agree} /> : null}
          <InOneSentence state={state} />
        </div>
      </div>
      <Foot {...{ work, state, onBack }} />
    </aside>
  );
}

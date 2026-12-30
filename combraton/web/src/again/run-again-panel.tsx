// The question before another run: what will happen, what the new run knows of the last one, which
// commands it starts, and its goal. Nothing starts before Run.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CommandsToRead, useCommandsToRead } from "../bars/commands-to-read.tsx";
import { ReadFirst, RunButton } from "../bars/draft-run.tsx";
import { SheetLine } from "../frame/step-sheet.tsx";
import { useHost } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { capital } from "../receipt/words.ts";
import { stepName } from "../work/reading.ts";
import { panelPlace } from "../work/side-panel.tsx";
import { CommandsOfNow } from "./commands.tsx";
import { lastRunNotes } from "./last-run-notes.ts";
import { chatStepOf } from "./start-words.ts";
import type { RunAgainQuestion } from "./use-run-again.ts";

/** What the panel is called. */
export const runAgainTitle = "Run it again";

interface PanelProps {
  readonly work: WorkView;
  readonly run: RunView;
  readonly question: RunAgainQuestion;
  readonly onBack: () => void;
  /** Leads to the drawing where the panel lies over it, or `null` beside it. */
  readonly onDrawing: (() => void) | null;
  /** Leads to the run that began meanwhile. */
  readonly onOther: () => void;
}

const Part = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <section className="flex flex-col gap-1.75">
    <h3 className="text-[0.8125rem] font-semibold">{title}</h3>
    {children}
  </section>
);

function whatHappens(work: WorkView, run: RunView, lastRun: string): readonly string[] {
  const count = work.workflow?.steps.length ?? 0;
  const chat = chatStepOf(work);
  const steps =
    count === 1
      ? "Its one step runs"
      : chat === null
        ? `All ${count} steps run, from the first one`
        : `${count - 1} of ${count} steps run. “${stepName(run.workflow, chat)}” is your chat, and is taken over`;
  return [
    steps,
    "It works in its own new copy of your folder",
    `${capital(lastRun)} and its result stay in the list`,
  ];
}

const Happens = ({ lines }: { readonly lines: readonly string[] }) => (
  <Part title="What happens">
    <ul className="flex flex-col gap-1.25 text-[0.84375rem]">
      {lines.map((line) => (
        <li key={line} className="flex gap-2.5">
          <CheckIcon aria-hidden className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 wrap-anywhere">{line}</span>
        </li>
      ))}
    </ul>
  </Part>
);

function LastRun({ told, problem }: Pick<RunAgainQuestion, "told" | "problem">) {
  if (problem) return <ProblemNote problem={problem} />;
  if (told === null) {
    return (
      <p role="status" className="text-[0.8125rem] text-muted-foreground">
        Looking at the last run…
      </p>
    );
  }
  const notes = lastRunNotes(told);
  if (notes.length === 0) return null;
  return (
    <ul className="flex flex-col divide-y rounded-xl border text-[0.8125rem] text-soft">
      {notes.map(({ title, text, files = [] }) => (
        <li key={title} className="px-3 py-2.5 wrap-anywhere">
          <strong className="font-semibold text-foreground">{title}</strong>{" "}
          {text ? <span>{text}</span> : null}
          {files.map((path) => (
            <span key={path} className="block font-mono text-xs">
              {path}
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

// Another run began while the person read. Nothing can start beside it.
const OtherRun = ({ onOther, onBack }: Pick<PanelProps, "onOther" | "onBack">) => (
  <>
    <div role="alert" className="w-full text-[0.8125rem]">
      <p className="font-semibold">Another run has begun.</p>
      <p>Only one run can work at a time, so nothing was started here.</p>
    </div>
    <Button look="main" onClick={onOther}>
      Go to that run
    </Button>
    <Button onClick={onBack}>Cancel</Button>
  </>
);

function Foot({ question, onBack, onOther }: PanelProps) {
  const { told, start, isStarting, other } = question;
  const { asked } = useCommandsToRead();
  const isLost = useLost() !== null;
  const off = isLost
    ? "Run is off until this page is connected again."
    : told === null && !isStarting
      ? "Run is off until it is known what the new run would be."
      : null;
  return (
    <section
      aria-label="Before it starts"
      className={`flex max-h-[50dvh] shrink-0 flex-wrap items-center gap-2 overflow-auto border-t bg-card px-4.5 py-3 ${breakButtons}`}
    >
      {start.problem ? (
        <div className="w-full">
          <ProblemNote problem={start.problem} />
        </div>
      ) : null}
      {other ? (
        <OtherRun {...{ onOther, onBack }} />
      ) : (
        <>
          <div id="why-not-again" className="w-full text-[0.8125rem] empty:hidden">
            <ReadFirst>{off === null ? asked : null}</ReadFirst>
            {isLost ? <p>{off}</p> : off === null ? null : <p className="sr-only">{off}</p>}
          </div>
          <RunButton
            {...{ off }}
            starting={isStarting}
            onRun={() => void start.run()}
            size="big"
            toldBy="why-not-again"
          />
          <Button className="min-h-10.5" onClick={onBack}>
            Cancel
          </Button>
          <CommandsToRead />
        </>
      )}
    </section>
  );
}

function Head({ isStarting, other }: Pick<RunAgainQuestion, "isStarting" | "other">) {
  const now = isStarting ? "The new run is starting" : "A new run, nothing has started yet";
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
          tabIndex={-1}
          className="rounded-sm text-[1.0625rem] leading-5.5 font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {runAgainTitle}
        </h2>
        <p className="text-[0.8125rem] leading-4.5 text-muted-foreground">
          {other ? "Nothing was started from here" : now}
        </p>
      </div>
    </header>
  );
}

/** The panel beside the drawing, or over it on a narrow page. */
export function RunAgainPanel(props: PanelProps) {
  const { work, run, question, onBack, onDrawing } = props;
  const { told, problem, other } = question;
  const { PanelRoom } = useHost();
  const lastRun = told === null ? "the last run" : `run ${told.last.number}`;
  return (
    <aside aria-label={runAgainTitle} className={`${panelPlace} bg-card`}>
      <PanelRoom isNarrow={false} />
      <SheetLine label="Back to the result" onBack={onBack} onDrawing={onDrawing} />
      <div className="flex min-h-0 flex-1 flex-col overflow-auto border-t">
        <Head {...question} />
        <div className="flex flex-1 flex-col gap-4 bg-background px-4.5 py-4">
          <Happens lines={whatHappens(work, run, lastRun)} />
          {/* The line below says already why nothing can start beside another run. */}
          {other ? null : <LastRun {...{ told, problem }} />}
          <Part title="Commands on your computer">
            <CommandsOfNow {...{ work, run, lastRun }} />
          </Part>
          <Part title="Goal">
            <p className="text-[0.84375rem] wrap-anywhere whitespace-pre-wrap text-soft">
              {told?.goal ?? work.goal}
            </p>
            {run.goal === undefined ? null : (
              <p className="text-[0.8125rem] text-muted-foreground">
                {capital(lastRun)} had another goal.
              </p>
            )}
          </Part>
        </div>
      </div>
      <Foot {...props} />
    </aside>
  );
}

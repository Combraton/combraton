// The quiet line over a drawing. It takes its own space, so it covers none of the drawing, and says in
// a few words what stands whole in the Plan.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { CheckIcon, ClockIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { BegunLine } from "../again/begun-from.tsx";
import { begunOf } from "../again/from-step-words.ts";
import { chatStepOf } from "../again/start-words.ts";
import { RunLinePlace, ZoomPlace } from "../drawing/large-places.tsx";
import { PathLine } from "../drawing/path-line.tsx";
import { useFirstTime } from "../drawing/use-first-time.ts";
import type { PathsOnScreen } from "../drawing/use-shown-paths.ts";
import { filled } from "../drawing/words.ts";
import { everyProblem } from "../edit/checks.ts";
import { SaveLine } from "../edit/save-line.tsx";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import type { Frame } from "../frame/use-frame.ts";
import type { WorkPlace } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { useNow } from "../parts/use-now.ts";
import { isStuck, shortNext, timesWords } from "../schedule/schedule-words.ts";
import { useNextAt } from "../schedule/use-next-at.ts";
import { shownRun } from "../work/reading.ts";
import { rulesWords, sortProblems } from "./rule-list.ts";

const linkLook =
  "cursor-pointer rounded-sm font-semibold underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const Link = ({
  onPress,
  isWarning = false,
  canShrink = false,
  children,
}: {
  readonly onPress: () => void;
  readonly isWarning?: boolean;
  /** Its words are cut where there is no room. */
  readonly canShrink?: boolean;
  readonly children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onPress}
    className={`${linkLook} ${canShrink ? "flex min-w-0" : "shrink-0"} ${isWarning ? "text-warning-foreground" : "text-soft"}`}
  >
    {children}
  </button>
);

const answersWords = (missing: number) =>
  missing === 1 ? "1 answer is missing" : `${missing} answers are missing`;

// A draft: what the rules say, what is missing, and the ways into the Plan.
function OfDraft({ work, frame }: { readonly work: WorkView; readonly frame: Frame }) {
  const edits = useDrawingEdits(work);
  const { drawing } = edits;
  const isStepOpen = frame.level === "step";
  const isNew = useFirstTime(isStepOpen);
  const toGoal = <Link onPress={() => frame.toPart("goal")}>Read the goal</Link>;
  if (work.state !== "draft" || drawing === null) {
    return (
      <>
        {work.state === "drawing" ? (
          <p className="min-w-0 truncate">The rules are checked when the drawing is done.</p>
        ) : null}
        {toGoal}
      </>
    );
  }
  const { broken, missing, looks } = sortProblems(everyProblem(work, drawing), drawing);
  const Icon = broken.length > 0 ? TriangleAlertIcon : CheckIcon;
  return (
    <>
      <span className="flex shrink-0 items-center gap-1.5">
        {/* The tick is not green: green is only for a command that passed. */}
        <Icon aria-hidden className={`size-4 ${broken.length > 0 ? "text-warning" : ""}`} />
        <Link onPress={() => frame.toPart("rules")} isWarning={broken.length > 0}>
          {rulesWords([...broken, ...looks])}
        </Link>
      </span>
      {missing.length > 0 ? (
        <Link onPress={() => frame.toPart("answers")}>{answersWords(missing.length)}</Link>
      ) : null}
      {toGoal}
      <span className="contents @max-beside/work:hidden">
        <Link onPress={() => frame.toPart("name")}>Name and template</Link>
      </span>
      {isNew ? (
        <p className="min-w-0 truncate">Click a step to change it, or to add one after it.</p>
      ) : null}
      {/* An open step says itself what was changed and saved. */}
      {isStepOpen ? null : <SaveLine edits={edits} className="min-w-0 flex-1 truncate" />}
    </>
  );
}

// A run: what it does, cut where the line ends, and the way to all of it. While a part of the drawing
// is out of sight, the line says which one instead. So nothing more lies over the drawing.
function OfRun({
  run,
  work,
  frame,
  isBoth,
  isPanelGone,
  onPlace,
}: {
  readonly run: RunView;
  readonly work: WorkView;
  readonly frame: Frame;
  readonly isBoth: boolean;
  readonly isPanelGone: boolean;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { workflow } = run;
  const begun = begunOf(run);
  const summary = filled(workflow.summary, workflow, work.values);
  return (
    <>
      <RunLinePlace />
      {begun && !isBoth ? (
        <div data-with-line className="contents peer-[:not(:empty)]:hidden data-bare:contents!">
          <BegunLine {...{ run, begun, onPlace }} chatStepId={chatStepOf(work)} />
        </div>
      ) : (
        // It gives way before the words of a schedule do.
        <p
          data-with-line
          className="min-w-0 shrink-[9999] truncate peer-[:not(:empty)]:hidden data-bare:block!"
        >
          {isBoth ? "Two paths. The first one is kept." : summary}
        </p>
      )}
      {/* The way to the whole workflow leads there too, so in a narrow line one of them is enough. */}
      <span
        data-with-line
        className={`contents data-bare:contents! ${isPanelGone ? "peer-[:not(:empty)]:@max-3xl:hidden" : "peer-[:not(:empty)]:@max-lg:hidden"}`}
      >
        <Link onPress={() => frame.toPart("goal")}>Read the goal</Link>
      </span>
    </>
  );
}

// When the work starts by itself. The next time stands here only where no panel says it.
function OfSchedule({
  work: { schedule },
  frame,
  isPanelGone,
}: {
  readonly work: WorkView;
  readonly frame: Frame;
  readonly isPanelGone: boolean;
}) {
  const now = useNow(schedule !== undefined, 60_000);
  const nextAt = useNextAt(schedule?.nextAt ?? null, now);
  if (schedule === undefined) return null;
  const { times, paused, zone } = schedule;
  const startsNothing = isStuck(schedule);
  const isWarning = startsNothing || (paused !== null && paused.why !== "you");
  const onPress = () => frame.toWorkflow("schedule");
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ClockIcon aria-hidden className={`size-4 shrink-0 ${isWarning ? "text-warning" : ""}`} />
      <Link {...{ onPress, isWarning }} canShrink>
        <span className="truncate">{timesWords(times)}</span>
        {paused === null ? null : <span className="shrink-0">, paused</span>}
        {startsNothing ? <span className="shrink-0">, starts nothing</span> : null}
      </Link>
      {nextAt !== null && isPanelGone ? (
        <span className="shrink-0 @max-3xl/line:hidden">{shortNext(times, nextAt, now, zone)}</span>
      ) : null}
    </span>
  );
}

/** The line, with the switch between two paths, and the way to a panel that is not there. */
export function DrawingLine(props: {
  readonly work: WorkView;
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly frame: Frame;
  readonly paths: PathsOnScreen;
}) {
  const { work, place, onPlace, frame, paths } = props;
  const { runs, isBoth, onShow } = paths;
  const run = shownRun(work, place.runId);
  const isPanelGone = frame.isNarrow || frame.level === null;
  const words = run ? (
    <OfRun {...{ run, work, frame, isBoth, isPanelGone, onPlace }} />
  ) : (
    <OfDraft {...{ work, frame }} />
  );
  const line = (
    <div
      // What a run does is cut, so its line stays one. The ways into the Plan of a draft go on below.
      className={`flex min-w-0 flex-[1_1_12rem] items-center gap-x-3.5 gap-y-1 ${run && !begunOf(run) ? "" : "flex-wrap"}`}
    >
      <OfSchedule {...{ work, frame, isPanelGone }} />
      {words}
    </div>
  );
  return (
    // On a phone the way to the panel goes below the words, before it would cover them.
    <div
      className={`@container/line flex min-h-10 shrink-0 flex-wrap items-center gap-x-3.5 gap-y-1 border-b bg-background py-1 ps-4.5 pe-3.5 text-[0.8125rem] text-muted-foreground ${breakButtons}`}
    >
      {runs && run ? (
        <PathLine shown={isBoth ? "both" : run.path} second={runs.second} onShow={onShow}>
          {line}
        </PathLine>
      ) : (
        line
      )}
      {isPanelGone ? (
        <Button size="small" data-show-workflow onClick={frame.show}>
          <DrawingIcon />
          Show the whole workflow
        </Button>
      ) : null}
      <ZoomPlace />
    </div>
  );
}

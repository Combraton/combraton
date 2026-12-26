// What stands around a drawing: the strip and the quiet line over it, and the bar under it.
import type { Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { AskedInChat } from "../bars/asked-in-chat.tsx";
import { GoalLine } from "../bars/goal-line.tsx";
import { barRoom, topRoom } from "../bars/room.ts";
import { SaveAsTemplate } from "../bars/save-as-template.tsx";
import { TroubleNote } from "../errors/trouble-note.tsx";
import { SoftScroll } from "../parts/soft-scroll.tsx";
import { canGrow } from "../work/grow-chat.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import type { BothPaths } from "./path-cards.ts";
import { PathLine } from "./path-line.tsx";
import { Story } from "./story.tsx";
import { drawnPaths, templateOf } from "./two-paths.ts";
import { useFirstTime } from "./use-first-time.ts";
import type { PathsOnScreen } from "./use-shown-paths.ts";
import { filled, inTurnSentence } from "./words.ts";

/** What a drawing gets from its page. */
export type DrawingProps = WorkScreenProps & {
  /** What stands over the drawing first, such as the changes of a draft. */
  readonly above: ReactNode;
  readonly paths: PathsOnScreen;
  /** Run was pressed and the server has not answered yet. */
  readonly starting: boolean;
  /** Starts the drawing. Problems and the setup question are shown around the drawing. */
  readonly onRun: () => void;
};

/** The drawing on screen: that of a run, or the draft. */
export interface Shown {
  readonly run: RunView | null;
  readonly workflow: Workflow;
  readonly values: WorkScreenProps["work"]["values"];
}

const ofChat = "A chat is a drawing with one step. Add what comes next.";
const howToChange = "Click a step to change it, or to add one after it.";
const pathName = "self-start rounded-md bg-ground px-1.5 text-xs font-semibold";

// Why a run stands still. Beside another path it says first which one it is.
function Trouble({ run, work, paths }: Pick<DrawingProps, "work" | "paths"> & { run: RunView }) {
  if (run.pause === null) return null;
  return (
    <>
      {paths.isBoth ? <p className={pathName}>{drawnPaths[run.path]}</p> : null}
      <TroubleNote run={run} pause={run.pause} projectId={work.projectId} />
    </>
  );
}

/** The strips with what there is to say, which path is shown, and what the drawing is for. */
export function Over(props: DrawingProps & Shown) {
  const { above, work, run, workflow, values, plainChat, paths } = props;
  const { goal, projectId } = work;
  const { runs, isBoth, onShow } = paths;
  const canChange = run === null && work.state === "draft";
  const inTurn = run?.endedAt ? null : inTurnSentence(workflow, goal);
  const isNew = useFirstTime(canChange && props.place.stepId !== null);
  const hints = [canChange && isNew ? howToChange : null, inTurn].filter((hint) => hint !== null);
  const seen = runs && isBoth ? [runs.first, runs.second] : run ? [run] : [];
  const grows = plainChat !== null && canGrow(plainChat);
  const goalLine = (
    <GoalLine
      goal={plainChat === null ? goal : <AskedInChat {...plainChat} />}
      summary={filled(workflow.summary, workflow, values)}
      says={isBoth ? "Two paths. The first one is kept." : grows ? ofChat : undefined}
      hints={hints}
      inStrip={canChange}
    >
      {run && plainChat === null ? (
        <SaveAsTemplate projectId={projectId} {...templateOf(work, run)} />
      ) : null}
    </GoalLine>
  );
  return (
    // In a small window, or with large letters, all of it scrolls: the drawing keeps its place.
    <div data-covers className="pointer-events-none! -mx-3 -mt-2.5">
      <SoftScroll
        ground="ground"
        inner={`flex flex-col gap-1.5 px-3 pt-2.5 pb-2 *:pointer-events-auto ${topRoom}`}
      >
        {above}
        {plainChat === null
          ? seen.map((one) => <Trouble key={one.runId} run={one} work={work} paths={paths} />)
          : null}
        {runs && run ? (
          <PathLine shown={isBoth ? "both" : run.path} second={runs.second} onShow={onShow}>
            {goalLine}
          </PathLine>
        ) : (
          goalLine
        )}
      </SoftScroll>
    </div>
  );
}

/** A bar for each path that still goes on, and always one for the new path. */
export function BelowBoth({ runs, ...props }: DrawingProps & Pick<BothPaths, "runs">) {
  const { first, second } = runs;
  const bars = [...(first.endedAt === null ? [first] : []), second].map((run) => (
    <section
      key={run.runId}
      aria-label={drawnPaths[run.path]}
      className="flex max-w-full flex-col items-center @max-lg:w-full"
    >
      <Story
        {...props}
        plain={null}
        notAdded={null}
        tools={null}
        said={null}
        run={run}
        workflow={run.workflow}
        path={drawnPaths[run.path]}
      />
    </section>
  ));
  if (bars.length === 1) return bars;
  // Together they hide no more of the drawing than one may. The room at the edges is for their shadows.
  return (
    <SoftScroll
      ground="ground"
      className="-mx-3 -mb-3.5 max-w-[calc(100%+1.5rem)] @max-lg:w-[calc(100%+1.5rem)]"
      inner={`flex flex-col items-center gap-2 px-3 pt-2 pb-3.5 ${barRoom}`}
    >
      {bars}
    </SoftScroll>
  );
}

// The drawing as "Apply" would make it, in the place of the real one. Nothing on it can be changed, and a
// line over it says that nothing of it has happened.
import { capital, thePath } from "@combraton/drawing";
import type { PressOfProposal, WorkView } from "@combraton/drawing/views";
import { use, useRef, useState } from "react";

import { goToBox } from "../ask/go-to-box.ts";
import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { Cards } from "../drawing/card-list.tsx";
import { Ground } from "../drawing/ground.tsx";
import { ZoomPlace } from "../drawing/large-places.tsx";
import { Lines } from "../drawing/lines.tsx";
import { LoopWords } from "../drawing/loop-words.tsx";
import { placesKey, readPlaces } from "../drawing/moved-storage.ts";
import { scaled } from "../drawing/moved.ts";
import { layoutOf } from "../drawing/places.ts";
import { type Covered, Stage } from "../drawing/stage.tsx";
import { Story } from "../drawing/story.tsx";
import { useViewKeys } from "../drawing/use-drawing-keys.ts";
import { useHeights } from "../drawing/use-heights.ts";
import { useRoving } from "../drawing/use-roving.ts";
import type { PathsOnScreen } from "../drawing/use-shown-paths.ts";
import { useView } from "../drawing/use-view.ts";
import type { Frame } from "../frame/use-frame.ts";
import type { WorkPlace } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { useUsedBy } from "../parts/model-name.ts";
import { counted } from "../receipt/words.ts";
import { isUntouched } from "./hindrance.tsx";
import { OpenProposalContext, type OpenProposalNow } from "./open-proposal.tsx";
import { DiscardButton, PressButton } from "./proposal-press.tsx";
import { type ProposedDrawing, proposedDrawing, withGone } from "./proposed-cards.ts";

interface ShownProps {
  readonly open: OpenProposalNow;
  readonly can: PressOfProposal;
  readonly work: WorkView;
}

// What is true of the run while the drawing shows something else.
function stillWords({ can, work, open: { now } }: ShownProps): string | null {
  if (!isUntouched(now)) return null;
  const run = work.runs.find(({ runId }) => runId === now.value?.runId);
  if (can.on !== "run" || !run) return "Nothing has changed yet.";
  if (run.state === "paused") return "The run stays paused as it was.";
  return "The run goes on as it was.";
}

/** The line over the drawing of a proposal, in the place of the line over the real one. */
export function ProposedLine({ open, can, work }: ShownProps) {
  const { isBoxHere, asItIs, toBox, now } = open;
  const { counted } = proposedDrawing(can, work, now.value?.runId ?? null);
  const isPart = now.value !== null && now.value.cannot !== null;
  const steps = counted ?? "no step is another one";
  const run = work.runs.find(({ runId }) => runId === now.value?.runId);
  const path = run && work.runs.length > 1 ? ` to ${thePath[run.path]}` : "";
  return (
    <div
      className={`@container/line flex min-h-10 shrink-0 flex-wrap items-center gap-x-3.5 gap-y-1 border-b bg-card py-1 ps-4.5 pe-3.5 text-[0.8125rem] text-muted-foreground ${breakButtons}`}
    >
      <p role="status" className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        <b className="font-semibold text-foreground">You see a proposed change{path}.</b>{" "}
        {isPart ? `The part that can still be done: ${steps}.` : `${capital(steps)}.`}{" "}
        {stillWords({ open, can, work })}
      </p>
      <Button size="small" look="quiet" onClick={asItIs}>
        Show the drawing as it is
      </Button>
      {isBoxHere ? null : (
        <Button size="small" onClick={() => toBox()}>
          Read it in the chat
        </Button>
      )}
      <ZoomPlace />
    </div>
  );
}

// The buttons of the box, where the box is not in sight. What still has to be read is read there.
function ProposedBar({ open, can, work }: ShownProps) {
  const { now, toBox } = open;
  const count = can.commands.length;
  const toRead =
    count === 0 ? "Read all of it in the chat first" : `${counted(count, "command")} to read`;
  const back = () => toBox();
  const say = () => {
    toBox();
    goToBox();
  };
  return (
    <Bar
      words={
        <>
          <p className={barTitle}>{isUntouched(now) ? "Nothing has changed yet" : "It was sent"}</p>
          <p className={barLine}>{now.isRead ? "You have read all of it" : toRead}</p>
        </>
      }
    >
      <PressButton {...{ now, can, work }} onRefused={back} />
      <DiscardButton now={now} onRefused={back} />
      <Button look="quiet" onClick={say}>
        Say it differently
      </Button>
    </Bar>
  );
}

function ProposedCanvas({
  drawing,
  workId,
  covered,
  onOpen,
}: {
  readonly drawing: ProposedDrawing;
  readonly workId: string;
  readonly covered: Covered;
  readonly onOpen: (stepId: string) => void;
}) {
  const { workflow, run, cards, signs } = drawing;
  const ground = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const { heights, text } = useHeights(root, cards.map(({ step }) => step.id).join(" "));
  // Every card stands where the person put it on the real drawing, and none is moved here.
  const [kept] = useState(() => readPlaces(placesKey(workId, run?.path)));
  const own = layoutOf(workflow, heights, text, scaled(kept, text), run ? { held: null } : null);
  const layout = withGone(own, drawing, heights, text);
  const changed = layout.order.find((id) => signs.has(id));
  const follow = layout.cards.get(changed ?? "") ?? null;
  const [asked] = useState(() => new Map<string, string>());
  const seen = useView(ground, { drawing: layout, covered, text, follow, asked });
  const roving = useRoving(root, layout, { first: changed ?? layout.order[0], openId: null });
  useViewKeys(seen, roving);
  return (
    <Ground {...{ ground, root, layout, text, seen, covered, cards }}>
      <Lines layout={layout} run={run} />
      <LoopWords layout={layout} workflow={workflow} run={run} onMax={null} />
      <Cards
        {...{ workflow, run, cards, layout, roving, signs, onOpen }}
        openId={null}
        // Whoever has to answer opens the step. Here nothing can be answered beside what has not happened.
        answers={() => null}
      />
    </Ground>
  );
}

/** The drawing with the proposed change, and under it what decides it and what stops the run. */
export function ProposedDrawingStage({
  open,
  can,
  work,
  place,
  paths,
  level,
  onPlace,
}: ShownProps & {
  readonly place: WorkPlace;
  readonly paths: PathsOnScreen;
  readonly level: Frame["level"];
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const usedBy = useUsedBy(work.projectId);
  const runId = open.now.value?.runId ?? null;
  const drawing = proposedDrawing(can, work, runId, usedBy);
  const run = work.runs.find((one) => one.runId === runId && one.endedAt === null) ?? null;
  const onOpen = (stepId: string) =>
    drawing.signs.has(stepId) ? open.toBox(stepId) : onPlace({ runId, stepId });
  return (
    <Stage
      place={paths.ground}
      top={null}
      bottom={
        <div className="flex max-w-full flex-col items-center gap-2 @max-lg:w-full">
          {/* A run that works can be stopped whatever the drawing shows. */}
          {run === null ? null : (
            <Story
              {...{ work, run, place, level, onPlace }}
              workflow={run.workflow}
              plain={null}
              notAdded={null}
              starting={false}
              onRun={() => undefined}
              onGoal={() => undefined}
              tools={null}
              said={null}
            />
          )}
          {open.isBoxHere ? null : <ProposedBar {...{ open, can, work }} />}
        </div>
      }
    >
      {(covered) => (
        <ProposedCanvas {...{ drawing, covered, onOpen }} workId={work.workId} key={runId} />
      )}
    </Stage>
  );
}

/** What the drawing shows in place of itself, or `null` while it shows itself. */
export function useShownProposal(): Pick<ShownProps, "open" | "can"> | null {
  const open = use(OpenProposalContext);
  return open === null || open.shown === null ? null : { open, can: open.shown };
}

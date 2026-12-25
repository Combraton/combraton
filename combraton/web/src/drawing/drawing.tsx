import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, useRef } from "react";

import { GoalLine } from "../bars/goal-line.tsx";
import { topRoom } from "../bars/room.ts";
import { SaveAsTemplate } from "../bars/save-as-template.tsx";
import { problemsBeforeRun } from "../edit/checks.ts";
import { setLoop } from "../edit/step-edits.ts";
import { type CanvasEdits, useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { TroubleNote } from "../errors/trouble-note.tsx";
import { RequestButtons } from "../needs-you/request.tsx";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { SoftScroll } from "../parts/soft-scroll.tsx";
import { changersOf } from "../step/run-changes.tsx";
import { shownRun, shownWorkflow, withEdits } from "../work/reading.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { Announce } from "./announce.tsx";
import { Canvas } from "./canvas.tsx";
import { type CardModel, cardsOf } from "./cards.ts";
import { PathLine } from "./path-line.tsx";
import { Said, useSaid } from "./said.tsx";
import { type Covered, groundDots, Stage } from "./stage.tsx";
import { Story } from "./story.tsx";
import { type CanvasHand, Tools } from "./tools.tsx";
import { filled, inTurnSentence } from "./words.ts";

// The answers inside the card that asks, with the way to what a question is asked about.
const answersOf =
  (run: RunView | null, onOpen: (stepId: string) => void) =>
  ({ step, requests }: CardModel) =>
    !run || requests.length === 0 ? null : (
      <>
        {requests.map((request) => (
          <RequestButtons
            key={request.requestId}
            runId={run.runId}
            request={request}
            titled={requests.length > 1}
            onOpenChat={onOpen}
          />
        ))}
        {step.kind === "question" && changersOf(run).length > 0 ? (
          <div>
            <Button look="quiet" size="small" onClick={() => onOpen(step.id)}>
              See the changes
            </Button>
          </div>
        ) : null}
      </>
    );

type DrawingProps = WorkScreenProps & {
  /** What stands over the drawing first, such as the changes of a draft. */
  readonly above: ReactNode;
  /** Run was pressed and the server has not answered yet. */
  readonly starting: boolean;
  /** Starts the drawing. Problems and the setup question are shown around the drawing. */
  readonly onRun: () => void;
};

/** The drawing on its ground, with what is said about it above, and what can be done below. */
export function Drawing(props: DrawingProps) {
  const { above, work, place } = props;
  const { drawing } = useDrawingEdits(work);
  const run = shownRun(work, place.runId);
  const { values, ...edited } = withEdits(work, run, drawing);
  const workflow = shownWorkflow({ ...edited, values }, run);
  if (!workflow) {
    return (
      <Stage top={above} bottom={null}>
        {(covered) => (
          <div
            className={`absolute inset-0 flex overflow-y-auto ${groundDots}`}
            style={{ paddingTop: covered.top }}
          >
            <EmptyPlace>
              {work.state === "couldNotDraw"
                ? "Nothing is drawn yet."
                : "An agent is drawing the workflow."}
            </EmptyPlace>
          </div>
        )}
      </Stage>
    );
  }
  // Another piece of work has other places for its cards, and nothing was said about it.
  return <Drawn key={work.workId} {...props} {...{ run, workflow, values }} />;
}

interface Shown {
  readonly run: RunView | null;
  readonly workflow: Workflow;
  readonly values: WorkScreenProps["work"]["values"];
}

function Drawn(props: DrawingProps & Shown) {
  const { work, place, onPlace, plainChat } = props;
  const canChange = plainChat === null && work.runs.length === 0 && work.state === "draft";
  const hand = useRef<CanvasHand>(null);
  const { say, ...said } = useSaid(useDrawingEdits(work));
  const edits = useCanvasEdits({
    work,
    canChange,
    openId: place.page === "drawing" ? place.stepId : null,
    onOpen: (stepId) => onPlace({ runId: place.runId, stepId }),
    onMessage: say,
  });
  const bottom = (
    <Story
      {...props}
      plain={plainChat !== null}
      tools={<Tools key="tools" hand={hand} />}
      said={<Said {...said} />}
    />
  );
  return (
    <Stage top={<Over {...props} />} bottom={bottom}>
      {(covered) => (
        <Steps {...props} covered={covered} edits={edits} canChange={canChange} hand={hand} />
      )}
    </Stage>
  );
}

const howToChange = "Click a step in the drawing to change it, or to add a step after it.";

// The strips with what there is to say, which path is shown, and what the drawing is for.
function Over({ above, work, run, workflow, values, plainChat, onPlace }: DrawingProps & Shown) {
  const { goal, projectId } = work;
  const canChange = run === null && work.state === "draft";
  const inTurn = run?.endedAt ? null : inTurnSentence(workflow, goal);
  const hints = [canChange ? howToChange : null, inTurn].filter((hint) => hint !== null);
  return (
    // In a small window, or with large letters, all of it scrolls: the drawing keeps its place.
    <div data-covers className="pointer-events-none! -mx-3 -mt-2.5">
      <SoftScroll
        ground="ground"
        inner={`flex flex-col gap-1.5 px-3 pt-2.5 pb-2 *:pointer-events-auto ${topRoom}`}
      >
        {above}
        {run?.pause && plainChat === null ? (
          <TroubleNote run={run} pause={run.pause} projectId={projectId} />
        ) : null}
        {run && work.runs.length > 1 ? <PathLine work={work} run={run} onPlace={onPlace} /> : null}
        <GoalLine goal={goal} summary={filled(workflow.summary, workflow, values)} hints={hints}>
          {run && plainChat === null ? (
            <SaveAsTemplate projectId={projectId} workflow={work.workflow ?? workflow} />
          ) : null}
        </GoalLine>
      </SoftScroll>
    </div>
  );
}

interface Changing {
  readonly covered: Covered;
  readonly edits: CanvasEdits;
  readonly canChange: boolean;
  readonly hand: RefObject<CanvasHand | null>;
}

function Steps({ covered, edits, canChange, hand, ...props }: DrawingProps & Shown & Changing) {
  const { work, place, onPlace, plainChat, run, workflow, values } = props;
  const { problems, startedFromChat } = work;
  // Before the first run, a card also says when an answer that its step needs is missing.
  const wrong = run ? problems : [...problems, ...problemsBeforeRun({ workflow, values })];
  const cards = cardsOf({ workflow, run, values, problems: wrong, plainChat, startedFromChat });
  const open = (stepId: string) => onPlace({ runId: place.runId, stepId });
  const { store } = useDrawingEdits(work);
  const setMax = ({ from, backTo }: Loop, max: number) =>
    store.change((now) => ({ ...now, workflow: setLoop(now.workflow, from, backTo, max) }));
  return (
    <>
      <Canvas
        workId={work.workId}
        workflow={workflow}
        run={run}
        cards={cards}
        covered={covered}
        openId={place.page === "drawing" ? place.stepId : null}
        onOpen={open}
        answers={answersOf(run, open)}
        onMax={canChange ? setMax : null}
        edits={edits}
        canChange={canChange}
        hand={hand}
      />
      <Announce cards={cards} />
    </>
  );
}

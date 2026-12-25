import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, useRef, useState } from "react";

import { problemsBeforeRun } from "../edit/checks.ts";
import { setLoop } from "../edit/step-edits.ts";
import { type CanvasEdits, type Message, useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { changersOf } from "../step/run-changes.tsx";
import { shownRun, shownWorkflow } from "../work/reading.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { Announce } from "./announce.tsx";
import { Canvas } from "./canvas.tsx";
import { type CardModel, cardsOf } from "./cards.ts";
import { PathLine } from "./path-line.tsx";
import { Said } from "./said.tsx";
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

// While there is nothing to draw yet, one plain sentence says why.
function NoDrawing({ work }: Pick<WorkScreenProps, "work">) {
  if (work.state !== "couldNotDraw") {
    return <EmptyPlace>An agent is drawing the workflow.</EmptyPlace>;
  }
  return (
    <div className="m-auto flex max-w-xl flex-col gap-2 p-6">
      {work.problems.map((problem) => (
        <ProblemNote
          key={problem.text}
          problem={{ message: problem.text, nextAction: "The button for that is above." }}
        />
      ))}
    </div>
  );
}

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
  // What the person has changed stands there at once, and not only when it is saved.
  const { workflow: draft, values } = drawing ?? work;
  const workflow = shownWorkflow({ ...work, workflow: draft }, run);
  if (!workflow) {
    return (
      <Stage top={above} bottom={null}>
        {(covered) => (
          <div
            className={`absolute inset-0 flex overflow-y-auto ${groundDots}`}
            style={{ paddingTop: covered.top }}
          >
            <NoDrawing work={work} />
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
  const { above, work, place, onPlace, plainChat, run } = props;
  const canChange = plainChat === null && work.runs.length === 0 && work.state === "draft";
  const hand = useRef<CanvasHand>(null);
  const { store, past } = useDrawingEdits(work);
  // A message is about the last change, so the next one takes it away.
  const [said, setSaid] = useState<{ message: Message; past: typeof past } | null>(null);
  const edits = useCanvasEdits({
    work,
    openId: place.page === "drawing" ? place.stepId : null,
    onOpen: (stepId) => onPlace({ runId: place.runId, stepId }),
    onMessage: (message) => setSaid({ message, past: store.read().past }),
  });
  const top = (
    <>
      {above}
      {run && work.runs.length > 1 ? <PathLine work={work} run={run} onPlace={onPlace} /> : null}
    </>
  );
  const bottom = (
    <>
      {canChange ? (
        <div className="mb-2 flex flex-col items-center gap-2 rounded-xl">
          <Said
            message={said && said.past === past ? said.message : null}
            onGone={() => setSaid(null)}
          />
          <Tools hand={hand} />
        </div>
      ) : null}
      <Below {...props} />
    </>
  );
  return (
    <Stage top={top} bottom={bottom}>
      {(covered) => (
        <Steps {...props} covered={covered} edits={edits} canChange={canChange} hand={hand} />
      )}
    </Stage>
  );
}

function Below({ work, run, workflow, values, plainChat, starting, onRun }: DrawingProps & Shown) {
  return (
    <Story
      work={work}
      run={run}
      summary={filled(workflow.summary, workflow, values)}
      inTurn={run?.endedAt ? null : inTurnSentence(workflow, work.goal)}
      plain={plainChat !== null}
      starting={starting}
      onRun={onRun}
    />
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

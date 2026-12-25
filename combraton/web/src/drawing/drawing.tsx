import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { problemsBeforeRun } from "../edit/checks.ts";
import { setLoop } from "../edit/step-edits.ts";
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
import { type Covered, groundDots, Stage } from "./stage.tsx";
import { Story } from "./story.tsx";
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
  const { above, work, place, onPlace } = props;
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
  const top = (
    <>
      {above}
      {run && work.runs.length > 1 ? <PathLine work={work} run={run} onPlace={onPlace} /> : null}
    </>
  );
  return (
    <Stage top={top} bottom={<Below {...props} {...{ run, workflow, values }} />}>
      {(covered) => <Steps {...props} {...{ run, workflow, values, covered }} />}
    </Stage>
  );
}

interface Shown {
  readonly run: RunView | null;
  readonly workflow: Workflow;
  readonly values: WorkScreenProps["work"]["values"];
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

function Steps(props: DrawingProps & Shown & { readonly covered: Covered }) {
  const { work, place, onPlace, plainChat, run, workflow, values, covered } = props;
  const { problems, startedFromChat } = work;
  // Before the first run, a card also says when an answer that its step needs is missing.
  const wrong = run ? problems : [...problems, ...problemsBeforeRun({ workflow, values })];
  const cards = cardsOf({ workflow, run, values, problems: wrong, plainChat, startedFromChat });
  const open = (stepId: string) => onPlace({ runId: place.runId, stepId });
  const { store } = useDrawingEdits(work);
  const canChange = plainChat === null && work.runs.length === 0 && work.state === "draft";
  const setMax = ({ from, backTo }: Loop, max: number) =>
    store.change((now) => ({ ...now, workflow: setLoop(now.workflow, from, backTo, max) }));
  return (
    <>
      <Canvas
        workflow={workflow}
        run={run}
        cards={cards}
        covered={covered}
        openId={place.page === "drawing" ? place.stepId : null}
        onOpen={open}
        answers={answersOf(run, open)}
        onMax={canChange ? setMax : null}
      />
      <Announce cards={cards} />
    </>
  );
}

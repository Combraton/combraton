import { rowsOf, type Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

import { problemsBeforeRun } from "../edit/checks.ts";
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
import { Story } from "./story.tsx";
import { filled, inTurnSentence } from "./words.ts";

/** How wide the drawing gets, by the most cards side by side. A loop needs room at the side. */
const widths = ["34rem", "34rem", "50rem", "60rem"];

function widthOf(workflow: Workflow): string {
  const widest = Math.max(1, ...rowsOf(workflow).map((ids) => ids.length));
  const side = workflow.loops.length > 0 ? " + 18rem" : "";
  return `calc(${widths[widest] ?? widths.at(-1)}${side})`;
}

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

/** The drawing: the story, the cards with their arrows, and Run. */
export function Drawing({
  work,
  place,
  onPlace,
  plainChat,
  starting,
  onRun,
}: WorkScreenProps & {
  /** Run was pressed and the server has not answered yet. */
  readonly starting: boolean;
  /** Starts the drawing. Problems and the setup question are shown around the drawing. */
  readonly onRun: () => void;
}) {
  const run = shownRun(work, place.runId);
  const workflow = shownWorkflow(work, run);
  if (!workflow) return <NoDrawing work={work} />;
  const { values, problems } = work;
  const { startedFromChat } = work;
  // Before the first run, a card also says when an answer that its step needs is missing.
  const wrong = run ? problems : [...problems, ...problemsBeforeRun({ workflow, values })];
  const cards = cardsOf({ workflow, run, values, problems: wrong, plainChat, startedFromChat });
  const open = (stepId: string) => onPlace({ runId: place.runId, stepId });
  return (
    <div className="@container w-full px-4 py-3">
      <div className="mx-auto flex flex-col gap-3" style={{ maxWidth: widthOf(workflow) }}>
        {run && work.runs.length > 1 ? <PathLine work={work} run={run} onPlace={onPlace} /> : null}
        <Story
          work={work}
          run={run}
          summary={filled(workflow.summary, workflow, values)}
          inTurn={run?.endedAt ? null : inTurnSentence(workflow, work.goal)}
          plain={plainChat !== null}
          starting={starting}
          onRun={onRun}
        />
        <Canvas
          workflow={workflow}
          run={run}
          cards={cards}
          openId={place.page === "drawing" ? place.stepId : null}
          onOpen={open}
          answers={answersOf(run, open)}
        />
        <Announce cards={cards} />
      </div>
    </div>
  );
}

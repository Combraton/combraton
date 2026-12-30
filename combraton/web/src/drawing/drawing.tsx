import type { Loop } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type RefObject, useRef } from "react";

import { useMarkedCards } from "../again/copied.tsx";
import { BranchByKey } from "../compare/branch-by-key.tsx";
import { problemsBeforeRun } from "../edit/checks.ts";
import { setLoop } from "../edit/step-edits.ts";
import { type CanvasEdits, useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { useHost } from "../host.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { useUsedBy } from "../parts/model-name.ts";
import { changersOf } from "../step/run-changes.tsx";
import { canGrow } from "../work/grow-chat.ts";
import { goalOfRun, shownRun, shownWorkflow, withEdits } from "../work/reading.ts";
import { growingEdits, useGrow } from "../work/use-grow.ts";
import { Announce } from "./announce.tsx";
import { BelowBoth, type DrawingProps, Over, type Shown } from "./around.tsx";
import { BothCanvas } from "./both-canvas.tsx";
import { Canvas } from "./canvas.tsx";
import { type CardModel, cardsOf } from "./cards.ts";
import { NewPathSaid } from "./new-path.tsx";
import { type BothPaths, bothPaths, cardsToSay } from "./path-cards.ts";
import { Said, useSaid } from "./said.tsx";
import { type Covered, groundDots, Stage } from "./stage.tsx";
import { Story } from "./story.tsx";
import { type CanvasHand, Tools } from "./tools.tsx";
import { cardKey } from "./two-paths.ts";
import { Changes } from "./run-told.tsx";
import { hasRoomForChanges } from "./what-changed.tsx";

// The answers inside the card that asks, with the way to what a question is asked about.
const answersOf =
  (run: RunView | null, onOpen: (stepId: string) => void) =>
  ({ step, requests }: CardModel) =>
    !run || requests.length === 0 ? null : (
      <>
        {requests.map((request) => (
          <RequestButtons
            key={request.requestId}
            run={run}
            request={request}
            titled={requests.length > 1}
            onCard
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

/** The drawing on its ground, with what is said about it above, and what can be done below. */
export function Drawing(props: DrawingProps) {
  const { work, place, plainChat, onPlace } = props;
  const run = plainChat === null ? shownRun(work, place.runId) : null;
  return (
    <>
      <OnePathOrBoth {...props} />
      {/* Not in one of the two, because one can become the other while the question is open. */}
      <BranchByKey key={work.workId} {...{ work, run, onPlace }} openId={place.stepId} />
    </>
  );
}

function OnePathOrBoth(props: DrawingProps) {
  const { above, work, place, paths } = props;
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
  const drawn = { ...props, run, workflow, values };
  if (paths.runs && paths.isBoth) {
    const both = bothPaths(work, paths.runs);
    const { second } = paths.runs;
    return (
      <Stage
        place={paths.ground}
        top={<Over {...drawn} run={second} workflow={second.workflow} />}
        bottom={
          <>
            <NewPathSaid runId={second.runId} />
            <BelowBoth {...props} runs={paths.runs} />
          </>
        }
      >
        {(covered) => <BothSteps {...props} both={both} covered={covered} />}
      </Stage>
    );
  }
  // Another piece of work has other places for its cards, and nothing was said about it.
  return <Drawn key={work.workId} {...drawn} />;
}

function Drawn(props: DrawingProps & Shown) {
  const { work, place, onPlace, plainChat, paths, run, workflow, values } = props;
  const canChange = plainChat === null && work.runs.length === 0 && work.state === "draft";
  const canMove = canChange || (plainChat === null && run !== null);
  const hand = useRef<CanvasHand>(null);
  const { drawing, store, past } = useDrawingEdits(work);
  const { say, ...said } = useSaid({ past, store, about: props.run?.path });
  const { grow, problem: notAdded } = useGrow();
  const agents = useHost().agents.map(({ agent }) => agent);
  const own = useCanvasEdits({
    workId: work.workId,
    drawing: canChange ? drawing : null,
    shown: { workflow, values },
    store,
    openId: place.page === "drawing" ? place.stepId : null,
    onOpen: (stepId) => onPlace({ runId: place.runId, stepId }),
    onMessage: say,
  });
  const chat = plainChat !== null && canGrow(plainChat) ? plainChat : null;
  const edits = chat ? growingEdits({ chat, agents, grow, onMessage: say }) : own;
  const bottom = (
    <Story
      {...props}
      plain={plainChat}
      notAdded={notAdded}
      tools={<Tools key="tools" hand={hand} />}
      said={<Said {...said} />}
    />
  );
  const beside = hasRoomForChanges(workflow, paths.width) ? <Changes {...props} /> : null;
  return (
    <Stage place={paths.ground} top={<Over {...props} />} beside={beside} bottom={bottom}>
      {(covered) => (
        <Steps
          {...props}
          {...{ covered, edits, canChange, canMove, hand }}
          canAdd={canChange || chat !== null}
        />
      )}
    </Stage>
  );
}

function BothSteps(props: DrawingProps & { readonly both: BothPaths; readonly covered: Covered }) {
  const { work, place, onPlace, both, covered } = props;
  const run = shownRun(work, place.runId) ?? both.runs.second;
  const open = ({ runId }: RunView, stepId: string) => onPlace({ runId, stepId, paths: "both" });
  const openKey = (stepId: string) => cardKey(both.shared.has(stepId) ? "both" : run.path, stepId);
  return (
    <>
      <BothCanvas
        both={both}
        goal={goalOfRun(work, both.runs.second)}
        covered={covered}
        openKey={place.page === "drawing" && place.stepId !== null ? openKey(place.stepId) : null}
        onOpen={open}
        answers={(of, card) => answersOf(of, (stepId) => open(of, stepId))(card)}
      />
      <Announce cards={cardsToSay(both)} />
    </>
  );
}

interface Changing {
  readonly covered: Covered;
  readonly edits: CanvasEdits;
  readonly canChange: boolean;
  readonly canMove: boolean;
  readonly canAdd: boolean;
  readonly hand: RefObject<CanvasHand | null>;
}

function Steps({
  covered,
  edits,
  canChange,
  canMove,
  canAdd,
  hand,
  ...props
}: DrawingProps & Shown & Changing) {
  const { work, place, onPlace, plainChat, run, workflow, values } = props;
  const { problems, startedFromChat, drawnBy } = work;
  // Before the first run, a card also says when an answer that its step needs is missing.
  const wrong = run ? problems : [...problems, ...problemsBeforeRun({ workflow, values })];
  const usedBy = useUsedBy(work.projectId);
  const about = { values, problems: wrong, drawnBy, plainChat, startedFromChat, usedBy };
  const cards = useMarkedCards(cardsOf({ workflow, run, ...about }));
  const open = (stepId: string) => onPlace({ runId: place.runId, stepId });
  const { store } = useDrawingEdits(work);
  const setMax = ({ from, backTo }: Loop, max: number) =>
    store.change((now) => ({ ...now, workflow: setLoop(now.workflow, from, backTo, max) }));
  return (
    <>
      <Canvas
        // A new path has other cards, with places of their own.
        key={run?.path === "second" ? "second" : "first"}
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
        canMove={canMove}
        canAdd={canAdd}
        hand={hand}
      />
      <Announce cards={cards} />
    </>
  );
}

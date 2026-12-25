import type { Loop } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type RefObject, useRef } from "react";

import { BranchByKey } from "../compare/branch-by-key.tsx";
import { problemsBeforeRun } from "../edit/checks.ts";
import { setLoop } from "../edit/step-edits.ts";
import { type CanvasEdits, useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { useHost } from "../host.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { changersOf } from "../step/run-changes.tsx";
import { canGrow } from "../work/grow-chat.ts";
import { goalOfRun, shownRun, shownWorkflow, withEdits } from "../work/reading.ts";
import { growingEdits, useGrow } from "../work/use-grow.ts";
import { Announce } from "./announce.tsx";
import { BelowBoth, type DrawingProps, Over, type Shown } from "./around.tsx";
import { BothCanvas } from "./both-canvas.tsx";
import { Canvas } from "./canvas.tsx";
import { type CardModel, cardsOf } from "./cards.ts";
import { changesTold } from "./changes-told.ts";
import { NewPathSaid } from "./new-path.tsx";
import { type BothPaths, bothPaths, cardsToSay } from "./path-cards.ts";
import { Said, useSaid } from "./said.tsx";
import { type Covered, groundDots, Stage } from "./stage.tsx";
import { Story } from "./story.tsx";
import { type CanvasHand, Tools } from "./tools.tsx";
import { cardKey } from "./two-paths.ts";
import { hasRoomForChanges, WhatChanged } from "./what-changed.tsx";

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
  const { work, place, onPlace, plainChat, paths, workflow } = props;
  const canChange = plainChat === null && work.runs.length === 0 && work.state === "draft";
  const hand = useRef<CanvasHand>(null);
  const { drawing, store, past } = useDrawingEdits(work);
  const { say, ...said } = useSaid({ past, store });
  const { grow, problem: notAdded } = useGrow();
  const agents = useHost().agents.map(({ agent }) => agent);
  const own = useCanvasEdits({
    workId: work.workId,
    drawing: canChange ? drawing : null,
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
          {...{ covered, edits, canChange, hand }}
          canAdd={canChange || chat !== null}
        />
      )}
    </Stage>
  );
}

// Only while no panel is open: it says what the panel of a step says, and takes room from the drawing.
function Changes({ work, place, onPlace, plainChat, run }: DrawingProps & Shown) {
  if (run === null || plainChat !== null || place.page !== "drawing" || place.stepId !== null)
    return null;
  const told = changesTold(run, work.values);
  const open = (stepId: string) => {
    // The list goes away, so the keyboard goes to the card of the step.
    document.querySelector<HTMLElement>(`[data-step="${CSS.escape(stepId)}"] > button`)?.focus();
    onPlace({ runId: place.runId, stepId });
  };
  return told.length === 0 ? null : <WhatChanged told={told} onOpen={open} />;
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
  readonly canAdd: boolean;
  readonly hand: RefObject<CanvasHand | null>;
}

function Steps({
  covered,
  edits,
  canChange,
  canAdd,
  hand,
  ...props
}: DrawingProps & Shown & Changing) {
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
        canAdd={canAdd}
        hand={hand}
      />
      {run !== null && plainChat === null ? (
        <BranchByKey key={run.runId} {...{ work, run, onPlace }} openId={place.stepId} />
      ) : null}
      <Announce cards={cards} />
    </>
  );
}

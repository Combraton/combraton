// A template on the same ground as a draft, with nothing in it that belongs to a run.
import type { Loop, Problem } from "@combraton/drawing";
import { useRef } from "react";

import { topRoom } from "../bars/room.ts";
import { Announce } from "../drawing/announce.tsx";
import { Canvas } from "../drawing/canvas.tsx";
import { cardsOf } from "../drawing/cards.ts";
import { LargePlacesAround } from "../drawing/large-places.tsx";
import { Said, useSaid } from "../drawing/said.tsx";
import { Stage } from "../drawing/stage.tsx";
import { type CanvasHand, Tools } from "../drawing/tools.tsx";
import { setLoop } from "../edit/step-edits.ts";
import { useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useUsedBy } from "../parts/model-name.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { SoftScroll } from "../parts/soft-scroll.tsx";
import { TemplateBar } from "./template-bar.tsx";
import { TemplateHead } from "./template-head.tsx";
import { TemplateStrip } from "./template-strip.tsx";
import type { TemplateEdits, TemplateStore } from "./template-store.ts";
import type { Saving } from "./use-save-template.ts";

interface CanvasProps {
  readonly projectId: string;
  /** The places of moved cards are kept for this name. */
  readonly id: string;
  readonly edits: TemplateEdits;
  readonly store: TemplateStore;
  readonly problems: readonly Problem[];
  readonly saving: Saving;
  readonly openId: string | null;
  readonly onOpen: (stepId: string | null) => void;
}

// In a small window, or with large letters, all of it scrolls: the drawing keeps its place.
const Top = ({ edits, store, problems, saving, onOpen }: CanvasProps) => (
  <div data-covers className="pointer-events-none! -mx-3 -mt-2.5">
    <SoftScroll
      ground="ground"
      inner={`flex flex-col gap-x-3.5 gap-y-1.5 px-3 pt-2.5 pb-2 *:pointer-events-auto @3xl:flex-row @3xl:items-start ${topRoom}`}
    >
      <div data-corner className="shrink-0 @3xl:w-62.5">
        <TemplateHead edits={edits} store={store} />
      </div>
      {/* What waits for an answer is seen without scrolling, also in a narrow window. */}
      <div
        className={`flex min-w-0 flex-col gap-1.5 @3xl:flex-1 ${edits.elsewhere || saving.problem ? "@max-3xl:order-first" : ""}`}
      >
        {saving.problem ? <ProblemNote problem={saving.problem} /> : null}
        <div className="flex min-w-0">
          <TemplateStrip {...{ edits, store, problems, onOpen }} onSave={saving.save} />
        </div>
      </div>
    </SoftScroll>
  </div>
);

const noRun = { run: null, plainChat: null, startedFromChat: null };

/** The drawing of a template, which the person changes like a draft. */
export function TemplateCanvas(props: CanvasProps) {
  const { projectId, id, edits, store, problems, saving, openId, onOpen } = props;
  const hand = useRef<CanvasHand>(null);
  const { say, ...said } = useSaid({ past: edits.past, store });
  const drawing = edits.mine;
  const { workflow, values } = drawing;
  const canvas = useCanvasEdits({ drawing, store, openId, onOpen, onMessage: say });
  const cards = cardsOf({ ...noRun, workflow, values, problems, usedBy: useUsedBy(projectId) });
  const setMax = ({ from, backTo }: Loop, max: number) =>
    store.change((now) => ({ ...now, workflow: setLoop(now.workflow, from, backTo, max) }));
  const tools = <Tools key="tools" hand={hand} />;
  const bar = { edits, store, problems, saving, tools, said: <Said {...said} /> };
  return (
    <LargePlacesAround>
      <Stage
        top={<Top {...props} />}
        bottom={<TemplateBar {...bar} isStepOpen={openId !== null} />}
      >
        {(covered) => (
          <>
            <Canvas
              workId={id}
              canAdd
              run={null}
              canChange
              edits={canvas}
              answers={() => null}
              onMax={setMax}
              {...{ workflow, cards, covered, openId, onOpen, hand }}
            />
            <Announce cards={cards} />
          </>
        )}
      </Stage>
    </LargePlacesAround>
  );
}

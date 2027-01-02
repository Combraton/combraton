// While an agent draws: who does what, how long already, its chat and Stop. The agent goes on when the
// person leaves the page.
import type { WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";

import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { Strip, stripRow } from "../bars/strip.tsx";
import { Turning } from "../bars/turning.tsx";
import { useCalls } from "../calls.ts";
import { aboutAgent } from "../edit/writing.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { tookBetween } from "../step/times.ts";
import { useSend } from "../use-send.ts";
import { drawingWords } from "./drawing-words.ts";
import { howLong } from "./how-long.ts";

/** The words and the buttons of this moment, for both places. */
function useDrawingNow(work: WorkView, stop: string) {
  const { openChat } = useHost();
  const { stopDrawing } = useCalls();
  const sending = useSend();
  const now = useNow();
  const took = tookBetween(work.drawnBy?.startedAt, now);
  // The chat is not there yet for the first moment.
  const chatId = work.drawnBy?.chatId;
  const buttons = (
    <>
      {chatId ? (
        <Button size="small" onClick={() => openChat(chatId)}>
          Open its chat
        </Button>
      ) : null}
      <Button
        size="small"
        disabled={sending.off}
        onClick={() => void sending.send(() => stopDrawing(aboutAgent(work)))}
      >
        <SquareIcon aria-hidden />
        {stop}
      </Button>
    </>
  );
  const time =
    took === null ? null : (
      <span aria-hidden className="ms-1.5 font-normal text-muted-foreground">
        {howLong(took)}
      </span>
    );
  return { ...drawingWords(work), time, buttons, problem: sending.problem };
}

/** Under the empty ground, while an agent makes the first drawing. */
export function FirstDrawingNow({ work }: { readonly work: WorkView }) {
  const { title, more, time, buttons, problem } = useDrawingNow(work, "Stop drawing");
  return (
    <Bar
      above={problem && <ProblemNote problem={problem} />}
      words={
        <>
          <p role="status" className={barTitle}>
            {title}
            {time}
          </p>
          <p role="status" className={barLine}>
            {more}
          </p>
        </>
      }
    >
      {buttons}
    </Bar>
  );
}

/** Over the drawing that is there, while an agent changes it. */
export function DrawingNow({ work }: { readonly work: WorkView }) {
  const { title, more, time, buttons, problem } = useDrawingNow(work, "Stop");
  return (
    <Strip>
      <div className={stripRow}>
        <Turning />
        <p role="status" className="font-semibold">
          {title}
          {time}
        </p>
        <p role="status" className="min-w-0 flex-[1_1_16rem] wrap-anywhere text-muted-foreground">
          {more}
        </p>
        {buttons}
      </div>
      {problem ? (
        <div className="py-1.5">
          <ProblemNote problem={problem} />
        </div>
      ) : null}
    </Strip>
  );
}

import type { WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";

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

/**
 * While an agent draws: who does what, how long already, its chat and Stop. The agent goes on when the
 * person leaves the page.
 */
export function DrawingNow({ work }: { readonly work: WorkView }) {
  const { openChat } = useHost();
  const { stopDrawing } = useCalls();
  const sending = useSend();
  const now = useNow();
  const { drawnBy } = work;
  const { title, more } = drawingWords(work);
  const took = tookBetween(drawnBy?.startedAt, now);
  // The chat is not there yet for the first moment.
  const chatId = drawnBy?.chatId;
  return (
    <Strip>
      <div className={stripRow}>
        <Turning />
        <p role="status" className="font-semibold">
          {title}
          {took === null ? null : (
            <span aria-hidden className="ms-1.5 font-normal text-muted-foreground">
              {howLong(took)}
            </span>
          )}
        </p>
        <p role="status" className="min-w-0 flex-[1_1_16rem] wrap-anywhere text-muted-foreground">
          {more}
        </p>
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
          Stop
        </Button>
      </div>
      {sending.problem ? (
        <div className="py-1.5">
          <ProblemNote problem={sending.problem} />
        </div>
      ) : null}
    </Strip>
  );
}

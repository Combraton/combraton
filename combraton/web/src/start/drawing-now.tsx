import type { WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";

import { Strip, stripRow } from "../bars/strip.tsx";
import { Turning } from "../bars/turning.tsx";
import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { useSend } from "../use-send.ts";
import { howLong } from "./how-long.ts";

// What to know while it takes its time.
const meanwhile = ({ sentBack, workflow }: WorkView) => {
  const back = `The checker found a problem, so the drawing went back ${sentBack === 1 ? "once" : "twice"}. `;
  const wait = workflow
    ? "The drawing below stays until the new one is here."
    : "This takes a minute or two. You can leave this page.";
  return `${sentBack > 0 ? back : ""}${wait}`;
};

/**
 * While an agent draws: who is at it, how long already, its chat and Stop. The agent goes on when the
 * person leaves the page.
 */
export function DrawingNow({ work }: { readonly work: WorkView }) {
  const { openChat } = useHost();
  const { stopDrawing } = useCalls();
  const sending = useSend();
  const now = useNow();
  const { workId, drawnBy, sentBack } = work;
  const name = drawnBy ? agentNames[drawnBy.agent] : "An agent";
  // The chat is not there yet for the first moment.
  const chatId = drawnBy?.chatId;
  return (
    <Strip>
      <div className={stripRow}>
        <Turning />
        <p role="status" className="font-semibold">
          {name} {sentBack === 0 ? "is drawing." : "corrects its drawing."}
          {drawnBy ? (
            <span aria-hidden className="ms-1.5 font-normal text-muted-foreground">
              {howLong(now - Date.parse(drawnBy.startedAt))}
            </span>
          ) : null}
        </p>
        <p className="min-w-0 flex-[1_1_16rem] text-muted-foreground">{meanwhile(work)}</p>
        {chatId ? (
          <Button size="small" onClick={() => openChat(chatId)}>
            Open its chat
          </Button>
        ) : null}
        <Button
          size="small"
          disabled={sending.off}
          onClick={() => void sending.send(() => stopDrawing({ workId }))}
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

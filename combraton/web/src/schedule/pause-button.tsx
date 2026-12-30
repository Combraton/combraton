// "Pause": one press and no question. It can take long until the server has it, and the page says so
// for just as long.
import { PauseIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

/** Stands there while the schedule is on. The news of the work that it is paused take it away. */
export function PauseButton({ workId }: { readonly workId: string }) {
  const { pauseSchedule } = useCalls();
  const { off, problem, send } = useSend();
  const isLost = useLost() !== null;
  const isOnItsWay = off && !isLost;
  return (
    <>
      <Button
        disabled={isLost}
        aria-disabled={isOnItsWay}
        onClick={() => (off ? undefined : void send(() => pauseSchedule({ workId })))}
        className="aria-disabled:cursor-default aria-disabled:opacity-64"
      >
        <PauseIcon aria-hidden />
        {isOnItsWay ? "Pausing…" : "Pause"}
      </Button>
      {/* A line of its own at the end, in a row of buttons and in a grid. */}
      <div role="status" className="order-last col-span-full w-full text-[0.8125rem] empty:hidden">
        {isOnItsWay
          ? "The pause is on its way. Until Combraton has it, a run can still start."
          : null}
        {isLost ? "This is off until the page is connected again." : null}
      </div>
      {problem ? (
        <div className="order-last col-span-full w-full">
          <ProblemNote problem={problem} />
        </div>
      ) : null}
    </>
  );
}

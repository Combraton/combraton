// "Pause": one press and no question. It can take long until the server has it, and the page says so
// for just as long.
import { PauseIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

/** The name of a button in a list, where several say the same: what it says, and of which work. */
export const nameIn = (says: string, title: string | undefined): string | undefined =>
  title === undefined ? undefined : `${says}: ${title}`;

/** Stands there while the schedule is on. The news of the work that it is paused take it away. */
export function PauseButton({
  workId,
  title,
}: {
  readonly workId: string;
  /** Of its work, in a list of several. */
  readonly title?: string;
}) {
  const { pauseSchedule } = useCalls();
  const { off, problem, send } = useSend();
  const isLost = useLost() !== null;
  const isOnItsWay = off && !isLost;
  const says = isOnItsWay ? "Pausing…" : "Pause";
  return (
    <>
      <Button
        aria-label={nameIn(says, title)}
        disabled={isLost}
        aria-disabled={isOnItsWay}
        onClick={() => (off ? undefined : void send(() => pauseSchedule({ workId })))}
        className="aria-disabled:cursor-default aria-disabled:opacity-64"
      >
        <PauseIcon aria-hidden />
        {says}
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

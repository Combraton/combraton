import type { ReactNode } from "react";

import { DrawingIcon } from "../parts/drawing-icon.tsx";

// The app's headline asks what to build, as the sentence above it does already. Only a screen reader
// still hears the question; on the screen the project stands alone.
const noQuestion = "[&_h1>span:first-child]:sr-only [&_h1>span:last-child>span+span]:sr-only";
// In a low window the choice of the project stands on one line, or it would lie under the bar at the top.
const oneLine =
  "[@media(max-height:34rem)]:[&>div]:flex-row [@media(max-height:34rem)]:[&>div]:justify-center [@media(max-height:34rem)]:[&>div]:gap-x-3 [@media(max-height:34rem)]:[&>div>*]:w-auto [@media(max-height:34rem)]:[&>div>:first-child]:min-w-0 [@media(max-height:34rem)]:[&>div>:not(:first-child)]:shrink-0 [@media(max-height:34rem)]:[&>div>*]:mt-0";
const small =
  "[&_h1]:text-sm! [&_h1]:text-muted-foreground! [&_h1_*]:text-sm! [&_h1]:tracking-normal! [&_h1_*]:tracking-normal!";

/**
 * How high a box over the message box may be, so that this head stays clear of the bar at the top.
 * The numbers are the room that the bar, the head and the message box take.
 */
export const roomOverMessage =
  "max-h-[max(12rem,min(60vh,calc(100dvh-32rem)))] [@media(min-height:34.01rem)_and_(max-height:46rem)]:max-h-[max(12rem,calc(100dvh-21rem))] [@media(max-height:34rem)]:max-h-[max(12rem,calc(100dvh-17rem))]";

/**
 * What stands over the message box of a new chat. With Workflow it is the sign, "Start a workflow" and
 * a sentence, where the window is high enough. The app's own headline, its `children`, holds the choice of a project and stays, small.
 */
export function StartHead({
  isWorkflow,
  children,
}: {
  readonly isWorkflow: boolean;
  readonly children: ReactNode;
}) {
  return (
    <>
      {isWorkflow ? (
        <div className="flex flex-col items-center gap-1 px-4 pb-1 text-center text-balance [@media(max-height:46rem)]:hidden">
          <span className="mb-2 flex size-10.5 items-center justify-center rounded-xl border bg-card shadow-card [&_svg]:size-5">
            <DrawingIcon />
          </span>
          <h2 className="text-lg font-bold">Start a workflow</h2>
          <p className="text-sm text-muted-foreground">
            Say what you want built. An agent can draw it, or pick a template.
          </p>
        </div>
      ) : null}
      <div className={isWorkflow ? `${small} ${noQuestion} ${oneLine}` : undefined}>{children}</div>
    </>
  );
}

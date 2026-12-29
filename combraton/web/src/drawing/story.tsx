import type { Workflow } from "@combraton/drawing";
import type { CallError, RunView, WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { ChatBar } from "../bars/chat-bar.tsx";
import { DraftRun } from "../bars/draft-run.tsx";
import { RunBar } from "../bars/run-bar.tsx";
import type { Frame } from "../frame/use-frame.ts";
import type { WorkPlace } from "../host.ts";
import type { PlainChat } from "../work/plain-chat.ts";
import { RunEnd } from "./run-end.tsx";

/** What stands under a drawing: what happens now in plain words, and what can be done about it. */
export function Story({
  work,
  run,
  workflow,
  place,
  plain,
  notAdded,
  starting,
  onRun,
  onPlace,
  tools,
  said,
  path,
  level,
}: {
  /** What stands beside the drawing. */
  readonly level: Frame["level"];
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly workflow: Workflow;
  readonly place: WorkPlace;
  /** A normal chat shown as a drawing: nothing of a run can be done with it. */
  readonly plain: PlainChat | null;
  /** Why the first step after a normal chat could not be added. */
  readonly notAdded: CallError | null;
  readonly starting: boolean;
  readonly onRun: () => void;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** What adds to a draft. */
  readonly tools: ReactNode;
  /** What was said about the last thing done to the drawing. */
  readonly said: ReactNode;
  /** The name of the path that it speaks of, where the drawing shows two. */
  readonly path?: string;
}) {
  if (plain) {
    return <ChatBar chat={plain} now={run?.now ?? ""} problem={notAdded} {...{ tools, said }} />;
  }
  if (run === null) {
    const isStepOpen = place.stepId !== null;
    return <DraftRun {...{ work, workflow, isStepOpen, starting, onRun, tools, said }} />;
  }
  if (run.pause === null && (run.state === "done" || run.mergedAt !== null)) {
    return <RunEnd key={run.runId} {...{ work, run, place, path, said, level, onPlace }} />;
  }
  // As the card of the step does it: beside the other path both stay on the screen.
  const onOpen = (stepId: string) =>
    onPlace(path ? { runId: run.runId, stepId, paths: "both" } : { runId: place.runId, stepId });
  return <RunBar {...{ work, run, path, onPlace, onOpen, said }} />;
}

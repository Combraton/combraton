import type { Workflow } from "@combraton/drawing";
import type { CallError, RunView, WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { ChatBar } from "../bars/chat-bar.tsx";
import { DraftRun } from "../bars/draft-run.tsx";
import { RunBar } from "../bars/run-bar.tsx";
import type { Frame } from "../frame/use-frame.ts";
import type { WorkPlace } from "../host.ts";
import type { PlainChat } from "../work/plain-chat.ts";
import { shownRun } from "../work/reading.ts";
import { RunEnd } from "./run-end.tsx";

// Where the drawing shows two paths, only one of them is in the panel.
const isInPanel = (work: WorkView, place: WorkPlace, { runId }: RunView): boolean =>
  shownRun(work, place.runId)?.runId === runId;

interface StoryProps {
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
  /** Leads to the goal in the Plan. */
  readonly onGoal: () => void;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** What adds to a draft. */
  readonly tools: ReactNode;
  /** What was said about the last thing done to the drawing. */
  readonly said: ReactNode;
  /** The name of the path that it speaks of, where the drawing shows two. */
  readonly path?: string;
}

/** What stands under a drawing: what happens now in plain words, and what can be done about it. */
export function Story(props: StoryProps) {
  const { work, run, workflow, place, plain, notAdded, starting } = props;
  const { onRun, onGoal, onPlace, tools, said, path, level } = props;
  if (plain) {
    return <ChatBar chat={plain} now={run?.now ?? ""} problem={notAdded} {...{ tools, said }} />;
  }
  const isStepOpen = place.stepId !== null;
  if (run === null) {
    return <DraftRun {...{ work, workflow, isStepOpen, starting, onRun, onGoal, tools, said }} />;
  }
  const isBeside = level === "workflow" && isInPanel(work, place, run);
  const shown = { work, run, path, said, isBeside, onPlace };
  if (run.pause === null && (run.state === "done" || run.mergedAt !== null)) {
    return <RunEnd key={run.runId} {...shown} />;
  }
  // As the card of the step does it: beside the other path both stay on the screen.
  const onOpen = (stepId: string) =>
    onPlace(path ? { runId: run.runId, stepId, paths: "both" } : { runId: place.runId, stepId });
  return <RunBar {...shown} onOpen={onOpen} />;
}

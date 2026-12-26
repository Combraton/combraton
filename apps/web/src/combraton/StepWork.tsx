// What an agent did, in the chat of its step. The person opens that chat to see it, so it stands open:
// each command and edit on its own line, and under a command that failed what it printed.
import "./stepWork.css";

import { createContext, use, useState } from "react";

import {
  type TimelineRow,
  TimelineRowCtx,
  WorkGroupViewCtx,
} from "../components/chat/timelineRowContext";
import type { WorkLogEntry } from "../session-logic";
import { commandFailed } from "./chatProblems";
import { factsInWords, ItemFacts } from "./ItemFacts";
import { isKeptOpen, keepAlone, keepOpen } from "./openWork";
import { ranLabel } from "./runLog/ranCommand";
import { withShortPaths } from "./runLog/shortPaths";

type LiveRow = Extract<TimelineRow, { kind: "work-live" }>;

/** Whether the timeline below shows the chat of a step. */
export const StepWorkContext = createContext(false);

/**
 * What a line of the timeline has to know: whether it is one of a step's chat, whether its command
 * failed there, what it `ran`, and whether it is open. `kept` still knows that when the line is back in sight.
 */
export function useStepRow(entry: WorkLogEntry, kept: Set<string>) {
  const inStep = use(StepWorkContext);
  const isAlone = use(WorkGroupViewCtx) === null;
  const item = entry.projectedItem?.item;
  const isFailed = inStep && item?.type === "command_execution" && commandFailed(item);
  const [chosen, setChosen] = useState(() => isKeptOpen(kept, entry.id));
  const setExpanded = (isOpen: boolean) => {
    keepOpen(kept, entry.id, isOpen);
    if (isAlone) keepAlone(kept, entry.id);
    setChosen(isOpen);
  };
  const ran = inStep ? ranLabel(entry) : undefined;
  return { inStep, ran, commandFailed: isFailed, expanded: chosen ?? isFailed, setExpanded };
}

/**
 * For the line of what an agent does now. The person opens or closes it, and when the next command
 * begins it is a line of its own, as open as they left it.
 */
export function useLiveRow({ groupedEntries, expanded }: LiveRow): () => void {
  const inStep = use(StepWorkContext);
  const kept = use(TimelineRowCtx).workGroupViewState.expandedEntries;
  const [entry, ...others] = groupedEntries;
  return () => {
    if (!inStep || entry === undefined || others.length > 0) return;
    keepOpen(kept, entry.id, !expanded);
    keepAlone(kept, entry.id);
  };
}

// An agent may give the whole path of a file. Here it begins in the folder of the step.
const itemOf = ({ projectedItem }: WorkLogEntry, folder: string | undefined) =>
  projectedItem && withShortPaths(projectedItem, folder ?? null).item;

/** The label of a line in a step's chat: `label`, and what stands beside it. */
export function stepLabel(
  label: string,
  entry: WorkLogEntry,
  isOpen: boolean,
  folder: string | undefined,
): string {
  const item = itemOf(entry, folder);
  return [label, item ? factsInWords(item, isOpen) : ""].filter(Boolean).join(", ");
}

/** How a command ended or what an edit changed, beside its line. An open edit says it itself. */
export function StepFacts({
  entry,
  isOpen,
  folder,
}: {
  readonly entry: WorkLogEntry;
  readonly isOpen: boolean;
  /** The folder that the agent works in. */
  readonly folder: string | undefined;
}) {
  const item = itemOf(entry, folder);
  return item ? <ItemFacts item={item} isOpen={isOpen} /> : null;
}

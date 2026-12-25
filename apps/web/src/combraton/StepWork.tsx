// What an agent did, in the chat of its step. The person opens that chat to see it, so it stands open:
// each command and edit on its own line, and under a command that failed what it printed.
import "./stepWork.css";

import { createContext, use, useState } from "react";

import type { WorkLogEntry } from "../session-logic";
import { commandFailed } from "./chatProblems";
import { ItemFacts } from "./ItemFacts";
import { isKeptOpen, keepOpen } from "./openWork";

/** Whether the timeline below shows the chat of a step. */
export const StepWorkContext = createContext(false);

/**
 * What a line of the timeline has to know: whether it is one of a step's chat, whether its command
 * failed there, and whether it is open. `kept` still knows that when the line is back in sight.
 */
export function useStepRow(entry: WorkLogEntry, kept: Set<string>) {
  const inStep = use(StepWorkContext);
  const item = entry.projectedItem?.item;
  const isFailed = inStep && item?.type === "command_execution" && commandFailed(item);
  const [chosen, setChosen] = useState(() => isKeptOpen(kept, entry.id));
  const setExpanded = (isOpen: boolean) => {
    keepOpen(kept, entry.id, isOpen);
    setChosen(isOpen);
  };
  return { inStep, commandFailed: isFailed, expanded: chosen ?? isFailed, setExpanded };
}

/** How a command ended or what an edit changed, beside its line. An open edit says it itself. */
export function StepFacts({
  entry,
  isOpen,
}: {
  readonly entry: WorkLogEntry;
  readonly isOpen: boolean;
}) {
  const item = entry.projectedItem?.item;
  if (!item || (isOpen && item.type === "file_change")) return null;
  return <ItemFacts item={item} />;
}

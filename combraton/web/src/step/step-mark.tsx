import type { AgentId, Step } from "@combraton/drawing";
import { CheckIcon, MessageCircleQuestionIcon } from "lucide-react";

import { AgentMark } from "../parts/agent-mark.tsx";

/** The sign of who does a step: an agent, a command or the person. `agent` is that of a chat. */
export function StepMark({
  step,
  agent = null,
}: {
  readonly step: Step | undefined;
  readonly agent?: AgentId | "unknown" | null;
}) {
  const by = agent ?? (step && "agent" in step ? step.agent : null);
  if (by !== null) return <AgentMark agent={by} />;
  if (!step) return null;
  const Icon = step.kind === "check" ? CheckIcon : MessageCircleQuestionIcon;
  return (
    <span className="inline-flex size-5.5 items-center justify-center rounded-md border border-input bg-card text-muted-foreground">
      <Icon aria-hidden className="size-3.5" />
    </span>
  );
}

const kinds: Readonly<Record<Step["kind"], string>> = {
  agent: "Agent step",
  review: "Review step, only reads",
  check: "Check",
  question: "Question to you",
};

/** What kind of step it is, before it has started. */
export const notStartedWords = (step: Step): string => `${kinds[step.kind]}, not started`;

import type { AgentId } from "@combraton/drawing";
import { CheckIcon, CircleQuestionMarkIcon } from "lucide-react";

import { AgentMark } from "./agent-mark.tsx";

// Each agent has its own soft colour. It only decorates: the name always stands beside it.
const tints: Readonly<Partial<Record<AgentId | "unknown", string>>> = {
  claude: "bg-primary/13 text-primary",
  codex: "bg-success/13 text-success-foreground",
  gemini: "bg-info/13 text-info-foreground",
  minimax: "bg-loop/13 text-loop",
};

/** The square sign of a step: its agent, a tick for a command, a question mark for the person. */
export function StepMark({
  agent,
  kind,
}: {
  /** `null` for a command and for a question to the person. */
  readonly agent: AgentId | "unknown" | null;
  readonly kind: "agent" | "review" | "check" | "question";
}) {
  const square = "inline-flex size-[22px] shrink-0 items-center justify-center rounded-md";
  if (agent !== null) {
    return (
      <span className={`${square} ${tints[agent] ?? "bg-muted text-foreground"}`}>
        <AgentMark agent={agent} named />
      </span>
    );
  }
  const Icon = kind === "check" ? CheckIcon : CircleQuestionMarkIcon;
  const look =
    kind === "check"
      ? "border border-line-strong bg-card text-soft"
      : "bg-warning/13 text-warning-foreground";
  return (
    <span aria-hidden className={`${square} ${look}`}>
      <Icon className="size-3.5" />
    </span>
  );
}

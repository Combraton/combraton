import { type AgentId, agentNames } from "@combraton/drawing";
import { BotIcon } from "lucide-react";

import { useHost } from "../host.ts";

export { agentNames };

/** An agent's picture. Its name is read out, unless `named` says that it stands beside it. */
export function AgentMark({
  agent,
  named = false,
}: {
  readonly agent: AgentId | "unknown";
  readonly named?: boolean;
}) {
  const { AgentPicture } = useHost();
  return (
    <span className="inline-flex size-5 shrink-0 items-center justify-center">
      <span aria-hidden className="contents">
        {agent === "unknown" ? <BotIcon className="size-4" /> : <AgentPicture agent={agent} />}
      </span>
      {named ? null : <span className="sr-only">{agentNames[agent]}</span>}
    </span>
  );
}

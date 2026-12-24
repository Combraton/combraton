import type { AgentId } from "@combraton/drawing";

import { useHost } from "../host.ts";

/** The names people know the agents by. A workflow file uses the short ones. */
export const agentNames: Readonly<Record<AgentId, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  minimax: "MiniMax",
  gemini: "Gemini",
};

/** An agent's picture. Its name is read out, unless `named` says that it stands beside it. */
export function AgentMark({
  agent,
  named = false,
}: {
  readonly agent: AgentId;
  readonly named?: boolean;
}) {
  const { AgentPicture } = useHost();
  return (
    <span className="inline-flex size-5 shrink-0 items-center justify-center">
      <span aria-hidden className="contents">
        <AgentPicture agent={agent} />
      </span>
      {named ? null : <span className="sr-only">{agentNames[agent]}</span>}
    </span>
  );
}

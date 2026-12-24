import type { AgentId } from "@combraton/drawing";

import { useHost } from "../host.ts";
import { agentNames } from "./agent-mark.tsx";

/** The entries of a choice of agent: those that are ready, and the chosen one also while it is not. */
export function AgentOptions({ chosen }: { readonly chosen: AgentId | null }) {
  const ready = useHost().agents.map(({ agent }) => agent);
  return (
    <>
      {chosen === null || ready.includes(chosen) ? null : (
        <option value={chosen}>{agentNames[chosen]} (not ready)</option>
      )}
      {ready.map((agent) => (
        <option key={agent} value={agent}>
          {agentNames[agent]}
        </option>
      ))}
    </>
  );
}

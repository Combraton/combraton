// Which agents of a drawing can work now, and what a person reads about the ones that cannot.
import type { AgentId } from "@combraton/drawing";
import { instanceOfAgent, type ServerProvider } from "@combraton-base/contracts";

import { miniMaxTroubles } from "./agentsMiniMax.ts";

const names: Readonly<Record<AgentId, string>> = {
  claude: "Claude",
  codex: "Codex",
  minimax: "MiniMax",
  gemini: "Gemini",
};
const agentIds: readonly AgentId[] = ["claude", "codex", "minimax", "gemini"];

/** The agent that works in this set-up agent of the app. */
export const agentOfInstance = (instanceId: string): AgentId | undefined =>
  agentIds.find((agent) => instanceOfAgent[agent] === instanceId);

/** What the person calls the agent that works in this set-up agent of the app. */
export function nameOfInstance(instanceId: string): string {
  const agent = agentOfInstance(instanceId);
  return agent === undefined ? "The agent" : names[agent];
}

/** What a person reads when an agent has no login. MiniMax has a key instead of a login. */
export const signInFirst = (instanceId: string): string =>
  instanceId === instanceOfAgent.minimax
    ? miniMaxTroubles.wrongKey
    : `${nameOfInstance(instanceId)} is signed out. Sign in, then continue.`;

/** Why an agent cannot do a step now. */
export interface NotReady {
  readonly why: "signedOut" | "agentFailed";
  readonly message: string;
}

/** The set-up agent that does the steps of `agent`, or why it cannot work now. */
export function agentNow(
  agent: AgentId,
  providers: readonly ServerProvider[],
): ServerProvider | NotReady {
  const instanceId = instanceOfAgent[agent];
  const provider = providers.find((candidate) => candidate.instanceId === instanceId);
  const name = names[agent];
  const notReady = (message: string): NotReady => ({ why: "agentFailed", message });
  if (provider === undefined) return notReady(`${name} is not set up in the settings.`);
  if (!provider.enabled) return notReady(`${name} is switched off in the settings.`);
  if (provider.auth.status === "unauthenticated") {
    return { why: "signedOut", message: signInFirst(instanceId) };
  }
  if (!provider.installed) return notReady(`${name} is not installed on this computer.`);
  return provider;
}

/** The agents that can work now: the only ones that `authorPrompt` may be given. */
export const readyAgents = (providers: readonly ServerProvider[]): readonly AgentId[] =>
  agentIds.filter((agent) => {
    const now = agentNow(agent, providers);
    if ("why" in now || now.status === "error") return false;
    return now.message !== miniMaxTroubles.noQuota;
  });

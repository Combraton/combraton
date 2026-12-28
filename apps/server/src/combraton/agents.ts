// Which agents of a drawing can work now, and what a person reads about the ones that cannot.
import { AgentId, agentNames, type ModelsOfAgent } from "@combraton/drawing";
import { RunnerError } from "@combraton/runner";
import {
  canWorkNow,
  instanceOfAgent,
  type ServerProvider,
  setUpAgentOf,
} from "@combraton-base/contracts";
import { resolveSelectableModel } from "@combraton-base/shared/model";
import { effortsOf } from "@combraton-base/shared/stepModel";
import * as Effect from "effect/Effect";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { miniMaxTroubles } from "./agentsMiniMax.ts";

/** How long a step or a drawing waits for the app to find an agent. */
const LONGEST_LOOK = "30 seconds";

/** The agent that works in this set-up agent of the app, or `null` when no drawing can use it. */
export const agentOfInstance = (instanceId: string): AgentId | null =>
  AgentId.literals.find((agent) => instanceOfAgent[agent] === instanceId) ?? null;

/** What the person calls the agent that works in this set-up agent of the app. */
export function nameOfInstance(instanceId: string): string {
  const agent = agentOfInstance(instanceId);
  return agent === null ? "The agent" : agentNames[agent];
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
  const provider = setUpAgentOf(agent, providers);
  const name = agentNames[agent];
  const notReady = (message: string): NotReady => ({ why: "agentFailed", message });
  if (provider === undefined) return notReady(`${name} is not set up in the settings.`);
  if (!provider.enabled) return notReady(`${name} is switched off in the settings.`);
  if (provider.auth.status === "unauthenticated") {
    return { why: "signedOut", message: signInFirst(provider.instanceId) };
  }
  if (!provider.installed) return notReady(`${name} is not installed on this computer.`);
  return provider;
}

/**
 * Right after its start, the app has not looked for the agents yet and calls each of them missing.
 * So one that seems not to be ready is looked for once more. This never opens a login.
 */
const lookFor = Effect.fnUntraced(function* (agent: AgentId) {
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const known = yield* registry.getProviders;
  const isOff = setUpAgentOf(agent, known)?.enabled === false;
  if (isOff || !("why" in agentNow(agent, known))) return known;
  const message = `The app is still looking for ${agentNames[agent]} on this computer. Try again in a moment.`;
  return yield* registry.refreshInstance(instanceOfAgent[agent]).pipe(
    Effect.timeoutOrElse({
      duration: LONGEST_LOOK,
      orElse: () => new RunnerError({ why: "agentFailed", message }),
    }),
  );
});

/** The set-up agent behind an agent. It fails with the reason when the agent cannot work now. */
export const checkReady = Effect.fn("combraton.checkReady")(function* (agent: AgentId) {
  const now = agentNow(agent, yield* lookFor(agent));
  return "why" in now ? yield* new RunnerError(now) : now;
});

/** The models of an agent, the person's own ones first, because no other list has those. */
export const modelsOf = (agent: AgentId) =>
  Effect.map(
    Effect.flatMap(ProviderRegistry.ProviderRegistry, ({ getProviders }) => getProviders),
    (providers): ModelsOfAgent => {
      const { models = [], modelsIncomplete = false } = setUpAgentOf(agent, providers) ?? {};
      const [own, others] = [true, false].map((isOwn) =>
        models.filter(({ isCustom }) => isCustom === isOwn),
      );
      return {
        models: [...(own ?? []), ...(others ?? [])].map((model) => {
          const { slug, name } = model;
          const efforts = effortsOf(model);
          return { model: slug, name: name === slug ? null : name, ...(efforts && { efforts }) };
        }),
        isWhole: models.length > 0 && !modelsIncomplete,
      };
    },
  );

/** Whether a model is in the list of its agent, or the app does not know the whole list yet. */
export const offersModel = (agent: AgentId, model: string) =>
  Effect.map(
    Effect.flatMap(ProviderRegistry.ProviderRegistry, ({ getProviders }) => getProviders),
    (providers) => {
      const { models = [], modelsIncomplete = false } = setUpAgentOf(agent, providers) ?? {};
      return modelsIncomplete || models.length === 0 || models.some(({ slug }) => slug === model);
    },
  );

/**
 * Whether an agent does not have this model and another one does. Nobody can say so without the whole
 * list of the agent itself. And a model that nobody lists can be new.
 */
export const isModelOfAnother = (agent: AgentId, model: string) =>
  Effect.map(
    Effect.flatMap(ProviderRegistry.ProviderRegistry, ({ getProviders }) => getProviders),
    (providers) => {
      const own = setUpAgentOf(agent, providers);
      if (!own?.enabled || own.modelsIncomplete || own.models.length === 0) return false;
      // Some lists have only the version of a model that reads more at once.
      const names = [model, `${model}[1m]`];
      const has = (one: AgentId) => {
        const provider = setUpAgentOf(one, providers);
        if (provider === undefined) return false;
        const { driver, models } = provider;
        return names.some((name) => resolveSelectableModel(driver, name, models) !== null);
      };
      return !has(agent) && AgentId.literals.some(has);
    },
  );

/** The agents that can work now: the only ones that `authorPrompt` may be given. */
export const readyAgents = Effect.filter(
  AgentId.literals,
  (agent) =>
    checkReady(agent).pipe(
      Effect.map(canWorkNow),
      Effect.orElseSucceed(() => false),
    ),
  // Beside each other, because looking for one that is not there can take a while.
  { concurrency: "unbounded" },
);

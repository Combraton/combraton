import type { AgentId } from "@combraton/drawing";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** The agents that can work right now: installed, switched on and signed in. The app's server provides it. */
export class ReadyAgents extends Context.Service<
  ReadyAgents,
  {
    /** In the order in which a person sees them. */
    readonly list: Effect.Effect<readonly AgentId[]>;
    /** The names of the models of an agent, or none while its list is not known. */
    readonly modelsOf: (agent: AgentId) => Effect.Effect<readonly string[]>;
    /** Whether an agent still has this model in its list. Also when its list is not known yet. */
    readonly offers: (agent: AgentId, model: string) => Effect.Effect<boolean>;
    /** Whether an agent does not have this model, but another one does: somebody mixed them up. */
    readonly isOfAnother: (agent: AgentId, model: string) => Effect.Effect<boolean>;
  }
>()("@combraton/server/ready-agents/ReadyAgents") {}

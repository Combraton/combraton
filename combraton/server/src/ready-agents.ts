import type { AgentId } from "@combraton/drawing";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** The agents that can work right now: installed, switched on and signed in. The app's server provides it. */
export class ReadyAgents extends Context.Service<
  ReadyAgents,
  {
    /** In the order in which a person sees them. */
    readonly list: Effect.Effect<readonly AgentId[]>;
  }
>()("@combraton/server/ready-agents/ReadyAgents") {}

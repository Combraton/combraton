import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ManagedLimits from "../policy/managedLimits.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";

/**
 * Refuses to link this server to Connect, which the T3 team runs, whoever asks.
 * It flips T3's own managed policy switch, so a link left from before is removed too.
 */
export const layerNoCombratonConnect = Layer.effect(
  ManagedPolicy.ManagedPolicy,
  Effect.map(ManagedPolicy.ManagedPolicy, (policy) =>
    ManagedPolicy.ManagedPolicy.of({
      ...policy,
      document: {
        ...policy.document,
        schemaVersion: 1,
        organization: policy.document?.organization ?? "Combraton",
        limits: { ...policy.document?.limits, connect: false },
      },
    }),
  ),
);

/** Whether a server of this build may use Connect. Commands ask the switch the server uses. */
export const connectAllowed = Effect.map(
  ManagedPolicy.ManagedPolicy,
  ManagedLimits.allowsConnect,
).pipe(Effect.provide(layerNoCombratonConnect.pipe(Layer.provide(ManagedPolicy.layer))));

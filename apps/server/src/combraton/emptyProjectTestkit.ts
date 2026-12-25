// What our database says about a project, for tests of the app's own code.
import { CallError } from "@combraton/drawing/views";
import { ProjectContents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

const cannotRead = new CallError({ reason: "failed", message: "Broken.", nextAction: "" });

/** Whether every project holds work or notes of ours, or that nobody can tell. */
export const layerHolding = (hasAny: boolean | "cannotRead") =>
  Layer.succeed(ProjectContents, {
    hasAny: Effect.fn("ProjectContents.hasAny")(function* () {
      return hasAny === "cannotRead" ? yield* cannotRead : hasAny;
    }),
  });

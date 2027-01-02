// The real look at what a branch of a run would hold, for tests of whole pieces of work that make none.
import { RunBranches } from "@combraton/server";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as VcsProcess from "../vcs/VcsProcess.ts";
import { lookAtBranch } from "./branchKeep.ts";

const layerComputer = VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer));

/** Looks with the git of this computer. To make a branch, or to send one, is not there. */
export const layerOnlyLooks = Layer.mock(RunBranches, {
  look: (which) => lookAtBranch(which).pipe(Effect.provide(layerComputer)),
});

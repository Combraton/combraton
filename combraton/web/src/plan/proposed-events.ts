// What the Plan says of the proposals that changed the drawing, or perhaps did: who asked, who proposed,
// and which steps are others since. One that surely changed nothing is not here.
import { oneLine } from "@combraton/drawing";

import { proposedSigns } from "../mending/change-sign.tsx";
import { inPlan, type Told, toldOf, whatItDid } from "../mending/told.ts";
import type { DecidedProposal } from "../mending/use-decided.ts";
import type { PlanEvent } from "./history.ts";

function eventOf(told: Told, { asked, madeAt, decidedAt }: DecidedProposal): PlanEvent | null {
  const says = inPlan(told, asked !== null);
  if (says === null) return null;
  const { what, at, steps, changes, stayed } = told;
  const wrote = asked === null || what === "takenBack" || what === "partBack" ? "" : oneLine(asked);
  const lines = steps.map((step) => `${proposedSigns[step.what].says}: ${step.name}`);
  return {
    at: what === "unknown" ? madeAt : at,
    what: says,
    more: [
      ...(wrote === "" ? [] : [`You wrote: “${wrote}”`]),
      ...stayed,
      ...(what === "backUnknown" ? [] : lines),
    ],
    ...(what === "backUnknown"
      ? { after: decidedAt }
      : { details: { title: whatItDid[what], lines: changes } }),
  };
}

/** What happened to the proposals. Of each one the newest comes first. */
export const proposedEvents = (proposals: readonly DecidedProposal[]): readonly PlanEvent[] =>
  proposals.flatMap((one) =>
    toldOf(one)
      .toReversed()
      .flatMap((told) => eventOf(told, one) ?? []),
  );

const whatChanged = ["applied", "takenBack", "partBack", "someBack"];

/** What the proposals of a work surely did with its drawing. */
export function doneBy(proposals: readonly DecidedProposal[]) {
  const all = proposals.flatMap(toldOf).map(({ what }) => what);
  return {
    hasChanged: all.some((what) => whatChanged.includes(what)),
    wasTakenBack: all.some((what) => what !== "applied" && whatChanged.includes(what)),
  };
}

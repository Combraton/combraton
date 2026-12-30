// What the Plan says of the proposals that changed the drawing, or perhaps did: who asked, who proposed,
// and which steps are others since. One that was discarded has changed nothing, so it is not here.
import { agentNames, oneLine } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";

import { proposedSigns } from "../mending/change-sign.tsx";
import { whatItDid } from "../mending/what-it-did.tsx";
import type { DecidedProposal } from "../mending/use-decided.ts";
import type { PlanEvent } from "./history.ts";

type Changing = DecidedProposal & { readonly state: "applied" | "takenBack" | "unknown" };

/** Whether this one changed the drawing, or nobody knows whether it did. */
const isChanging = (one: DecidedProposal): one is Changing =>
  one.state === "applied" || one.state === "takenBack" || one.state === "unknown";

function saysOf({ state, agent, asked }: Changing): string {
  const name = agentNames[agent];
  if (state === "takenBack") return `You took back what ${name} had proposed`;
  if (state === "unknown") return `Nobody knows whether what ${name} proposed was done`;
  return asked === null
    ? `${name} proposed in the chat, you applied`
    : `You asked in the chat, ${name} proposed, you applied`;
}

function eventOf(one: Changing): PlanEvent {
  const { state, asked, decidedAt, madeAt, changes, steps = [] } = one;
  const wrote = asked === null ? "" : oneLine(asked);
  const lines = steps.map(({ what, name }) => `${proposedSigns[what].says}: ${name}`);
  return {
    at: decidedAt ?? madeAt,
    what: saysOf(one),
    more: [...(wrote === "" ? [] : [`You wrote: “${wrote}”`]), ...lines],
    details: { title: whatItDid[state], lines: changes },
  };
}

/** The proposals that changed the drawing, the newest first. */
export const proposedEvents = (proposals: readonly DecidedProposal[]): readonly PlanEvent[] =>
  proposals.filter(isChanging).map(eventOf);

const decidedTime = ({ decidedAt }: DecidedProposal) => Date.parse(decidedAt ?? "");

/** The proposal that was applied or taken back last. */
export const newestDone = (proposals: readonly DecidedProposal[]): DecidedProposal | undefined =>
  proposals
    .filter(({ state }) => state === "applied" || state === "takenBack")
    .toSorted((one, other) => decidedTime(other) - decidedTime(one))[0];

/**
 * Whether this is the last change that the work tells of. The sentence of a taking back is not in the
 * list, so there only an agent that drew later counts.
 */
export function isLastChange(
  { lastChange, drawnBy }: Pick<WorkView, "lastChange" | "drawnBy">,
  proposal: DecidedProposal,
): boolean {
  if (lastChange === null) return false;
  if (proposal.state === "takenBack") {
    return !(Date.parse(drawnBy?.startedAt ?? "") > decidedTime(proposal));
  }
  return proposal.changes.some((change) => lastChange.startsWith(change.replace(/\.$/, "")));
}

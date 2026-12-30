// The buttons that decide about a proposal, the same ones in its box and under the drawing that shows it.
import type { PressOfProposal, WorkView } from "@combraton/drawing/views";

import { use } from "react";

import type { WasRead } from "../bars/use-read-first.ts";
import { Button } from "../parts/button.tsx";
import { RunPressedContext } from "../work/use-start-run.ts";
import { stepRowsOf } from "./proposal-rows.ts";
import type { ProposalNow, Way } from "./use-proposal.ts";

const pressNames: Readonly<Record<Way, string>> = { apply: "Apply", takeBack: "Take it back" };

const askedWords = (was: WasRead | null, way: Way): string | null => {
  if (was === null || was === "read") return null;
  const again = `Then press ${pressNames[way]} again.`;
  return was === "unread"
    ? `Read all of it first. ${again}`
    : `This window is too small to read all of it. Make it larger, or its letters smaller. ${again}`;
};

// "Apply these two" when the rest cannot be done any more.
function partWords(way: Way, can: PressOfProposal, work: WorkView): string {
  const count = stepRowsOf(can, work.values).length;
  const part = count === 1 ? "this one" : count === 2 ? "these two" : "this part";
  return way === "apply" ? `Apply ${part}` : `Take ${part} back`;
}

/** "Apply" or "Take it back", with what stands in its way. All that it does is read first. */
export function PressButton({
  now,
  can,
  work,
  onRefused,
}: {
  readonly now: ProposalNow;
  readonly can: PressOfProposal;
  readonly work: WorkView;
  /** The press did nothing: something is still to be read, or the server said no. */
  readonly onRefused?: () => void;
}) {
  const { way, value, pressing, discarding, was, unsent, press } = now;
  const { giveUp } = use(RunPressedContext);
  const isPart = value !== null && value.cannot !== null;
  const send = async () => {
    giveUp();
    if (!(await press())) onRefused?.();
  };
  return (
    <>
      <Button
        look="main"
        disabled={pressing.off || discarding.off || unsent !== null}
        // The second click of a double click is no press of its own.
        onClick={({ detail }) => (detail < 2 ? void send() : undefined)}
      >
        {isPart ? partWords(way, can, work) : pressNames[way]}
      </Button>
      <p role="status" className="order-last basis-full text-[0.8125rem] text-soft empty:hidden">
        {unsent ?? askedWords(was, way)}
      </p>
    </>
  );
}

/** "Discard". It needs no reading, because it changes nothing. */
export const DiscardButton = ({
  now: { pressing, discarding, discard },
  onRefused,
}: {
  readonly now: ProposalNow;
  readonly onRefused?: () => void;
}) => (
  <Button
    disabled={pressing.off || discarding.off}
    onClick={() => void discard().then((isDone) => (isDone ? undefined : onRefused?.()))}
  >
    Discard
  </Button>
);

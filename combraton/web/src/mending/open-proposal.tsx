// What the page of a work knows of its open proposal: its box in the chat and the drawing that shows it
// are about the same one, and what was read in one of them counts in the other.
import type { PressOfProposal, WorkView } from "@combraton/drawing/views";
import { createContext, type ReactNode, use } from "react";

import type { Frame } from "../frame/use-frame.ts";
import { useStateFor } from "../use-state-for.ts";
import { type DecidedNow, useDecided } from "./use-decided.ts";
import { type ProposalNow, useProposal } from "./use-proposal.ts";

interface Seeing {
  /** The box is on the page. Then the drawing beside it shows the change by itself. */
  readonly isBoxHere: boolean;
  /** What the person chose, or `null`: the drawing with the change, or as it is. */
  readonly chosen: boolean | null;
  /** The step whose row in the box the person wants to see. */
  readonly wanted: string | null;
}

/** The proposals of a work, and the ways between the box of the open one and the drawing that shows it. */
export interface OpenProposalNow extends Pick<Seeing, "isBoxHere" | "wanted"> {
  readonly now: ProposalNow;
  /** What became of the others. */
  readonly decided: DecidedNow;
  /** Leads to what the Plan says of them. */
  readonly toHistory: () => void;
  /** What the drawing shows in place of itself, or `null`: only what the press would really do. */
  readonly shown: PressOfProposal | null;
  /** Shows the change on the drawing. `null` while the drawing beside the box shows it already. */
  readonly toDrawing: (() => void) | null;
  /** Shows the drawing as it is, until the person asks for the change again. */
  readonly asItIs: () => void;
  /** Leads to the box, and there to the row of a step. */
  readonly toBox: (stepId?: string) => void;
  /** The box says that it came or went, and that it led to the row. */
  readonly onBox: (isHere: boolean) => void;
  readonly onLed: () => void;
}

/** `null` where a page shows no work of its own. */
export const OpenProposalContext = createContext<OpenProposalNow | null>(null);

/** The proposals of the work whose page this is. */
export function useOpenProposal(): OpenProposalNow {
  const open = use(OpenProposalContext);
  if (open === null) throw new Error("Only the page of a work knows its proposals.");
  return open;
}

const byItself: Seeing = { isBoxHere: false, chosen: null, wanted: null };

/** Goes around everything that speaks of the open proposal of a work. */
export function OpenProposalAround({
  work,
  frame,
  isPage,
  isOldRun,
  children,
}: {
  readonly work: WorkView;
  readonly frame: Frame;
  /** The whole workflow has a page of its own, with no drawing beside it. */
  readonly isPage: boolean;
  /** An old run is on the screen. No proposal changes it, so its drawing never shows one. */
  readonly isOldRun: boolean;
  readonly children: ReactNode;
}) {
  const proposalId = work.proposal?.proposalId ?? null;
  const now = useProposal(work, proposalId, "apply");
  const decided = useDecided(work, frame.hasWorkflow);
  const [{ isBoxHere, chosen, wanted }, change] = useStateFor(proposalId ?? "none", byItself);
  const can = now.value?.state === "open" && !isOldRun ? now.value.can : null;
  const isShown = proposalId !== null && (chosen ?? isBoxHere);
  const leave = isPage ? (frame.leave ?? frame.toDrawing) : frame.isNarrow ? frame.toDrawing : null;
  const toDrawing = () => {
    change({ chosen: leave === null ? null : true });
    leave?.();
  };
  const value: OpenProposalNow = {
    now,
    decided,
    toHistory: () => frame.toPart("history"),
    isBoxHere,
    wanted,
    shown: isShown ? can : null,
    toDrawing: can === null || (isShown && leave === null) ? null : toDrawing,
    asItIs: () => change({ chosen: false }),
    toBox: (stepId) => {
      change({ wanted: stepId ?? null });
      if (!isBoxHere) frame.toWorkflow("chat");
    },
    // Whoever comes back to the box sees both as they come by themselves.
    onBox: (isHere) =>
      change({ isBoxHere: isHere, ...(isHere && chosen === true && { chosen: null }) }),
    onLed: () => change({ wanted: null }),
  };
  return <OpenProposalContext value={value}>{children}</OpenProposalContext>;
}

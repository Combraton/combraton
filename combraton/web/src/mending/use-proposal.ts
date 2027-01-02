// One proposal of an agent, and the presses on it. The server says what a press would do, and the press
// sends the name of that back.
import type { CallError, Proposal, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import type { Command } from "../bars/read-commands.ts";
import { useReadFirst, type WasRead } from "../bars/use-read-first.ts";
import { readableAt } from "../bars/use-to-read.ts";
import { useCalls } from "../calls.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { newsOf } from "../receipt/words.ts";
import { useAnswer } from "../use-answer.ts";
import { type Sending, useSend } from "../use-send.ts";
import { proposalWithoutKeys } from "../work/work-without-keys.ts";
import { toReadIn } from "./proposal-facts.ts";

/** What the main press does: "Apply" for an open proposal, "Take it back" for one that was applied. */
export type Way = "apply" | "takeBack";

/** A proposal as the page knows it now. */
export interface ProposalNow {
  readonly way: Way;
  /** `null` while it is read for the first time. */
  readonly value: Proposal | null;
  readonly problem: CallError | null;
  readonly pressing: Sending;
  readonly discarding: Sending;
  /** All that the press would do was in clear sight. */
  readonly isRead: boolean;
  /** What the last press found: `null` before any, and once there is something else to read. */
  readonly was: WasRead | null;
  /** Why nothing can be pressed: something that the person typed is not saved. */
  readonly unsent: string | null;
  /** Does what the box shows, once all of it was read. It says whether the server did it. */
  readonly press: () => Promise<boolean>;
  readonly discard: () => Promise<boolean>;
}

/** What can make a press do something else: another drawing, another run, or a step that began. */
export const newsFor = ({ version, state, runs }: WorkView): string =>
  [version, state, ...runs.map((run) => `${run.plan} ${newsOf(run)}`)].join();

const pressable: Readonly<Record<Way, Proposal["state"]>> = { apply: "open", takeBack: "applied" };

// `can` of an applied proposal is the way back, and must never stand under "Apply".
const forPress = (value: Proposal | null, way: Way): Proposal | null =>
  value === null || value.state === pressable[way] ? value : { ...value, can: null, cannot: null };

// Reads it again as often as a press on it may do something else.
function useShown(work: WorkView, proposalId: string | null, way: Way) {
  const { showProposal } = useCalls();
  const [looks, setLooks] = useState(0);
  const ask = useCallback(
    () =>
      proposalId === null
        ? Promise.resolve(null)
        : showProposal({ proposalId }).then(proposalWithoutKeys),
    [showProposal, proposalId],
  );
  const answered = useAnswer(ask, `${newsFor(work)} ${looks}`);
  return {
    ...answered,
    value: forPress(answered.value, way),
    onAgain: () => setLooks((before) => before + 1),
  };
}

// In the box of this press. Another box can have the same steps in it.
const placeIn = (name: string) => (page: Element, text: Command) =>
  readableAt(
    page.querySelector(
      `[data-press="${CSS.escape(name)}"] [data-proposed="${CSS.escape(text.stepId)}"] :is(code, [data-text])`,
    ),
    text,
  );

/** A proposal and the presses on it. Without an id it is none. */
export function useProposal(work: WorkView, proposalId: string | null, way: Way): ProposalNow {
  const { applyProposal, takeBackProposal, dismissProposal } = useCalls();
  const edits = useDrawingEdits(work);
  const { value, problem, onAgain } = useShown(work, proposalId, way);
  const pressing = useSend(`${proposalId}`);
  const discarding = useSend(`${proposalId}`);
  const can = value?.can ?? null;
  const seen = can?.seen ?? "nothing";
  const { isRead, ask: askFirst } = useReadFirst(can === null ? [] : toReadIn(can), {
    name: seen,
    placeOf: placeIn(seen),
    toTop: true,
  });
  const [last, setLast] = useState<{ readonly of: string; readonly was: WasRead } | null>(null);
  const send = async () => {
    if (proposalId === null || can === null) return;
    // What the server sends next is the person's own doing, so Undo takes it back. A run that goes on
    // brings its new drawing by itself, and there Undo has nothing to do.
    const isOfWork = can.on === "draft" || can.on === "nextRun";
    if (isOfWork) edits.store.pressed(true);
    try {
      await (way === "apply" ? applyProposal : takeBackProposal)({ proposalId, seen });
    } catch (error) {
      if (isOfWork) edits.store.pressed(false);
      // After a refused press it may do something else.
      onAgain();
      throw error;
    }
  };
  return {
    way,
    value,
    problem,
    pressing,
    discarding,
    isRead,
    was: last?.of === seen ? last.was : null,
    unsent: whyNotSent(edits),
    press: async () => {
      if (can === null) return false;
      const was = askFirst();
      setLast({ of: seen, was });
      return was === "read" && (await pressing.send(send));
    },
    discard: async () =>
      proposalId !== null && (await discarding.send(() => dismissProposal({ proposalId }))),
  };
}

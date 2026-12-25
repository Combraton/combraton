import type { RunView } from "@combraton/drawing/views";

import { useRunLog } from "../log/use-run-log.ts";
import type { DrawingProps, Shown } from "./around.tsx";
import { changesTold, type Told } from "./changes-told.ts";
import { focusCard } from "./focus-card.ts";
import { WhatChanged } from "./what-changed.tsx";

/**
 * "What changed" beside the drawing of one path. Only while no panel is open: it says what the panel
 * of a step says, and takes room from the drawing.
 */
export function Changes({ run, ...props }: DrawingProps & Shown) {
  const { place, plainChat } = props;
  if (run === null || plainChat !== null || place.page !== "drawing" || place.stepId !== null)
    return null;
  return <ToldOfRun {...props} run={run} />;
}

function ToldOfRun({
  work,
  run,
  onPlace,
}: Pick<DrawingProps, "work" | "onPlace"> & { readonly run: RunView }) {
  // Until the log is there, and when it cannot be read, the last results stand here alone.
  const told = changesTold(run, work.values, useRunLog(run).value?.lines ?? null);
  const open = ({ stepId, opens }: Told) => {
    // The list goes away, so the keyboard goes to the card of the step.
    focusCard(stepId);
    onPlace({ runId: run.runId, stepId, ...(opens === "changes" ? { tab: opens } : {}) });
  };
  return told.length === 0 ? null : <WhatChanged told={told} onOpen={open} />;
}

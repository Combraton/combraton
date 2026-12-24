import type { Pause, RunView } from "@combraton/drawing/views";

import { EmptyPlace } from "../parts/index.ts";

/** Why a run stands still, what the failed command printed, and the buttons that let it go on. */
export function TroubleNote({ pause }: { readonly run: RunView; readonly pause: Pause }) {
  return <EmptyPlace>{pause.text} The next actions come here.</EmptyPlace>;
}

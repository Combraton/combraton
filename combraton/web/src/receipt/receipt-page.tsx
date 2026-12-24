import type { RunView } from "@combraton/drawing/views";

import { EmptyPlace } from "../parts/index.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";

/** The short account of a finished run: asked, done, proved, not proved, and what it cost. */
export function ReceiptPage(_props: WorkScreenProps & { readonly run: RunView }) {
  return <EmptyPlace>The receipt comes here.</EmptyPlace>;
}

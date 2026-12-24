import type { WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/index.ts";
import { SidePanel } from "../work/side-panel.tsx";

/**
 * Every open question and permission of a piece of work, on all its paths, with the answers. An
 * `agentQuestion` has no answers here: its button opens the chat of that step, with `onPlace`.
 */
export function NeedsYou({
  onClose,
}: {
  readonly work: WorkView;
  /** Goes to the step that asks. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  return (
    <SidePanel title="Needs you" onClose={onClose}>
      <EmptyPlace>The questions for you come here.</EmptyPlace>
    </SidePanel>
  );
}

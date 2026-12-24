import type { WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/index.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { stepName } from "../work/reading.ts";

/** What a click on a card opens before the first run: the step, to change it. */
export function StepEditor({
  work,
  stepId,
  onClose,
}: {
  readonly work: WorkView;
  readonly stepId: string;
  /** Goes to another step, for example to one that was just added. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  return (
    <SidePanel title={stepName(work.workflow, stepId)} onClose={onClose}>
      <EmptyPlace>The tools to change this step come here.</EmptyPlace>
    </SidePanel>
  );
}

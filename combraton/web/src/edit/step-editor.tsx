import type { WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { StepPanel } from "../step/step-panel.tsx";

/**
 * What a click on a card opens before the first run. Changing a step is not built yet, so it shows
 * the step as it is written.
 */
export function StepEditor({
  work,
  stepId,
  onPlace,
  onClose,
}: {
  readonly work: WorkView;
  readonly stepId: string;
  /** Goes to another step, for example to one that was just added. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  return <StepPanel work={work} run={null} stepId={stepId} onPlace={onPlace} onClose={onClose} />;
}

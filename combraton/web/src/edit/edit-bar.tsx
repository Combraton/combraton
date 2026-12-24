import type { WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";

/**
 * Over a drawing that has not run yet. Changing it is not built yet, so nothing stands here: the
 * drawing marks a broken step, and says beside Run why it cannot run.
 */
export function EditBar(_props: {
  readonly work: WorkView;
  /** `stepId` is the step that is open in the `StepEditor`. */
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  return null;
}

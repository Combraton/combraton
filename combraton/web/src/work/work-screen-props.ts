import type { CallError, WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";

/** What every part of a work's page gets: the work, where we are in it, and how to go elsewhere. */
export interface WorkScreenProps {
  readonly work: WorkView;
  readonly place: WorkPlace;
  /** Goes to another place of this work. What is left out is as in the plain drawing. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** Why the work may be out of date, or `null`. */
  readonly problem: CallError | null;
  /** A normal chat shown as a drawing. It is not saved as work, so no call knows its `workId`. */
  readonly plainChat: boolean;
}

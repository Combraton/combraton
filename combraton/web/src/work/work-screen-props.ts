import type { CallError, WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import type { PlainChat } from "./plain-chat.ts";

/** What every part of a work's page gets: the work, where we are in it, and how to go elsewhere. */
export interface WorkScreenProps {
  readonly work: WorkView;
  readonly place: WorkPlace;
  /** Goes to another place of this work. What is left out is as in the plain drawing. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** Why the work may be out of date, or `null`. */
  readonly problem: CallError | null;
  /**
   * The normal chat that is shown as a drawing, or `null` for real work. It is not saved, so no call
   * knows its `workId`. Its card takes the agent from here, because only this can say "unknown".
   */
  readonly plainChat: PlainChat | null;
}

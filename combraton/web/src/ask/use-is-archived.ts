import type { WorkView } from "@combraton/drawing/views";

import { useAllWork } from "../use-all-work.ts";

/** Whether this piece of work is in the archive. Only its row in the list says it. */
export const useIsArchived = ({ workId }: WorkView): boolean =>
  useAllWork().state.some((row) => row.workId === workId && row.archived);

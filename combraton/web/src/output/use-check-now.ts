import type { CheckNow } from "@combraton/drawing/views";
import { useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useIsSeen } from "../files/follower.ts";

/** What the command of a check does now, and whether the page still hears of it. */
export interface Following {
  /** `null` while no command works, or as long as nothing is known. */
  readonly atWork: CheckNow["atWork"];
  /** The server cannot be heard, so these can be old lines. */
  readonly isLost: boolean;
}

const nothing: Following = { atWork: null, isLost: false };

/** Follows the command of a step, only while `isWanted` and while the person can see the page. */
export function useCheckNow(runId: string, stepId: string, isWanted: boolean): Following {
  const { watchCheck } = useCalls();
  const isSeen = useIsSeen();
  const [following, setFollowing] = useState(nothing);
  useEffect(() => {
    if (!isWanted || !isSeen) return undefined;
    return watchCheck(
      { runId, stepId },
      ({ atWork }) => setFollowing({ atWork, isLost: false }),
      () => setFollowing(({ atWork }) => ({ atWork, isLost: true })),
    );
  }, [watchCheck, runId, stepId, isWanted, isSeen]);
  return isWanted ? following : nothing;
}

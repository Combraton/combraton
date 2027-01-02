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

/**
 * Follows the command of a step in this round, only while `isWanted` and while the person can see the
 * page. A new round begins with nothing, and not with what the last one printed.
 */
export function useCheckNow(
  { runId, stepId, round }: { runId: string; stepId: string; round: number },
  isWanted: boolean,
): Following {
  const { watchCheck } = useCalls();
  const isSeen = useIsSeen();
  const key = `${runId} ${stepId} ${round}`;
  const [heard, setHeard] = useState({ key, following: nothing });
  useEffect(() => {
    if (!isWanted || !isSeen) return undefined;
    return watchCheck(
      { runId, stepId },
      ({ atWork }) => setHeard({ key, following: { atWork, isLost: false } }),
      () =>
        setHeard((last) => {
          const { atWork } = last.key === key ? last.following : nothing;
          return { key, following: { atWork, isLost: true } };
        }),
    );
  }, [watchCheck, runId, stepId, key, isWanted, isSeen]);
  return isWanted && heard.key === key ? heard.following : nothing;
}

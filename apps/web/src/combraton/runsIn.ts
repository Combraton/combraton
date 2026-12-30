// Where Combraton runs, seen from this page. A schedule starts something only while that goes on.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { RunsIn } from "@combraton/web";

import { isElectron } from "../env";
import { isMacPlatform } from "../lib/utils";
import { type RemoteOpenResolution, useRemoteOpenResolution } from "../remoteOpen";

/** Until the page knows better, it says what is true everywhere. */
export function runsInOf({
  resolution: { state, isResolved },
  isApp,
  isMac,
}: {
  readonly resolution: RemoteOpenResolution;
  /** The page is a window of the desktop app, which has the server of this computer in it. */
  readonly isApp: boolean;
  readonly isMac: boolean;
}): RunsIn {
  if (!isResolved || state.mode !== "local-exec") return "elsewhere";
  if (!isApp) return "thisComputer";
  // Only on a Mac the app goes on after its last window was closed.
  return isMac ? "macApp" : "app";
}

/** The same for the server of this environment. */
export const useRunsIn = (environmentId: EnvironmentId): RunsIn =>
  runsInOf({
    resolution: useRemoteOpenResolution(environmentId),
    isApp: isElectron,
    isMac: isMacPlatform(navigator.platform),
  });

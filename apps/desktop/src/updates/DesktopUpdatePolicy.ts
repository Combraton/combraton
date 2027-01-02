/**
 * DesktopUpdatePolicy - what the desktop updater may do. In this app: nothing, in every build.
 *
 * @module DesktopUpdatePolicy
 */
import type { ManagedUpdatesMode } from "@combraton-base/contracts";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

export interface UpdatePolicy {
  readonly mode: ManagedUpdatesMode;
  readonly feedUrl: string | undefined;
  readonly allowNightly: boolean;
  /** Why the updater is restricted, shown in place of update actions; `null` when unmanaged. */
  readonly message: string | null;
}

export class DesktopUpdatePolicy extends Context.Service<DesktopUpdatePolicy, UpdatePolicy>()(
  "@combraton-base/desktop/updates/DesktopUpdatePolicy",
) {}

export const unmanagedUpdatePolicy: UpdatePolicy = {
  mode: "auto",
  feedUrl: undefined,
  allowNightly: true,
  message: null,
};

/** Combraton does not update itself: our releases have no feed to update from. No policy changes that. */
export const layer = Layer.succeed(DesktopUpdatePolicy, {
  mode: "off",
  feedUrl: undefined,
  allowNightly: true,
  message:
    "Combraton does not update itself. Newer versions are on github.com/Combraton/combraton/releases.",
});

export const layerTest = (policy: UpdatePolicy = unmanagedUpdatePolicy) =>
  Layer.succeed(DesktopUpdatePolicy, policy);

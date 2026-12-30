import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { DatabaseMigrationProgress } from "@combraton-base/contracts";

import type { BackendStartupFailure } from "../backend/DesktopBackendManager.ts";

/** Startup health of the primary local backend, read by the startup recovery window. */
export type PrimaryBackendStartup =
  | { readonly _tag: "Starting" }
  | { readonly _tag: "Ready" }
  | ({ readonly _tag: "Failing" } & BackendStartupFailure);

/** What the page last said of all work: how much is under way, waits, and would start by a schedule. */
export interface DesktopWorkCounts {
  readonly atWork: number;
  readonly waiting: number;
  readonly scheduled: number;
}

/** What it is before a page has said anything, and after that page is gone. */
export const noWork: DesktopWorkCounts = { atWork: 0, waiting: 0, scheduled: 0 };

export class DesktopState extends Context.Service<
  DesktopState,
  {
    readonly backendReady: Ref.Ref<boolean>;
    readonly quitting: Ref.Ref<boolean>;
    // A plain quit destroyed every window and waits on shutdown; no restart or install owns the exit.
    readonly quitClosedWindows: Ref.Ref<boolean>;
    // Set by DesktopUpdates.configure, which runs before the first backend start.
    readonly canInstallUpdates: Ref.Ref<boolean>;
    readonly primaryBackendStartup: SubscriptionRef.SubscriptionRef<PrimaryBackendStartup>;
    readonly databaseMigrationProgress: Ref.Ref<DatabaseMigrationProgress | null>;
    // For the number on the Dock icon and the question before a quit.
    readonly workCounts: Ref.Ref<DesktopWorkCounts>;
    // Where the page holds something of the person's that is not saved. "" is a place without a name.
    readonly unsaved: Ref.Ref<readonly string[]>;
  }
>()("@combraton-base/desktop/app/DesktopState") {}

const make = Effect.all({
  backendReady: Ref.make(false),
  quitting: Ref.make(false),
  quitClosedWindows: Ref.make(false),
  canInstallUpdates: Ref.make(false),
  primaryBackendStartup: SubscriptionRef.make<PrimaryBackendStartup>({ _tag: "Starting" }),
  databaseMigrationProgress: Ref.make<DatabaseMigrationProgress | null>(null),
  workCounts: Ref.make(noWork),
  unsaved: Ref.make<readonly string[]>([]),
});

export const layer = Layer.effect(DesktopState, make);

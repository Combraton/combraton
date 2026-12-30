import * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as HostProcess from "@combraton-base/shared/HostProcess";

import * as DesktopState from "../../app/DesktopState.ts";
import * as ElectronApp from "../../electron/ElectronApp.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import {
  SET_NOTIFICATION_BADGE_CHANNEL,
  SET_UNSAVED_CHANNEL,
  SET_WORK_COUNTS_CHANNEL,
} from "../channels.ts";

const NotificationBadge = Schema.Struct({
  count: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2_147_483_647 })),
  image: Schema.NullOr(
    Schema.String.check(
      Schema.isMaxLength(16_384),
      Schema.isPattern(/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i),
    ),
  ),
});

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }));
const WorkCounts = Schema.Struct({
  atWork: Count,
  waiting: Count,
  // A page from before schedules does not send it, and its other two numbers must still count.
  scheduled: Count.pipe(Schema.withDecodingDefault(Effect.succeed(0))),
});

// They hold the names of projects and drawings, which come from outside.
const UnsavedPlaces = Schema.Array(
  Schema.String.check(
    Schema.isMaxLength(200),
    Schema.isPattern(/^[^\p{Cc}\p{Zl}\p{Zp}\u200e\u200f\u202a-\u202e\u2066-\u2069]*$/u),
  ),
).check(Schema.isMaxLength(50));

/**
 * Shows the unread number of chats, plus what waits for the person in all work. A focused window
 * has read the first, while the second stays until it is answered. Returns the unread number.
 */
function applyNotificationBadge(
  platform: NodeJS.Platform,
  { count, image }: typeof NotificationBadge.Type,
  waiting: number,
): number {
  try {
    if (Electron.BrowserWindow.getFocusedWindow()) count = 0;
    if (platform === "win32") {
      const overlay = count > 0 && image ? Electron.nativeImage.createFromDataURL(image) : null;
      for (const window of Electron.BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) {
          window.setOverlayIcon(
            overlay?.isEmpty() ? null : overlay,
            count > 0 ? `${count} threads with new notifications` : "",
          );
        }
      }
    } else if (platform === "darwin" || platform === "linux") {
      Electron.app.setBadgeCount(count + waiting);
    }
  } catch (error) {
    Effect.runSync(Effect.logWarning("Could not update notification badge", error));
  }
  return count;
}

/** Forgets what a page said of all work and of unsaved changes, once that page is gone: nobody would take it back. */
export const forgetWorkCounts = Effect.fn("desktop.ipc.forgetWorkCounts")(function* () {
  const state = yield* DesktopState.DesktopState;
  yield* Ref.set(state.workCounts, DesktopState.noWork);
  yield* Ref.set(state.unsaved, []);
  // The page's unread chats are gone with it, so no number is left to show.
  yield* Effect.sync(() => Electron.app.setBadgeCount(0)).pipe(Effect.ignoreCause({ log: true }));
});

export const installNotificationBadge = Effect.fn("desktop.ipc.installNotificationBadge")(
  function* () {
    const ipc = yield* DesktopIpc.DesktopIpc;
    const app = yield* ElectronApp.ElectronApp;
    const platform = yield* HostProcess.Platform;
    const state = yield* DesktopState.DesktopState;
    let unread = 0;
    const show = (badge: typeof NotificationBadge.Type) => {
      unread = applyNotificationBadge(platform, badge, Ref.getUnsafe(state.workCounts).waiting);
    };
    const clear = () => {
      show({ count: 0, image: null });
      for (const window of Electron.BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.webContents.send(SET_NOTIFICATION_BADGE_CHANNEL);
      }
    };
    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: SET_NOTIFICATION_BADGE_CHANNEL,
        payload: NotificationBadge,
        result: Schema.Void,
        handler: (badge) =>
          Effect.sync(() => {
            if (badge.count > 0 && Electron.BrowserWindow.getFocusedWindow()) clear();
            else show(badge);
          }),
      }),
    );
    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: SET_WORK_COUNTS_CHANNEL,
        payload: WorkCounts,
        result: Schema.Void,
        handler: Effect.fn("desktop.ipc.setWorkCounts")(function* (counts) {
          yield* Ref.set(state.workCounts, counts);
          // Windows draws its number from a picture that only the page can make.
          if (platform !== "win32") show({ count: unread, image: null });
        }),
      }),
    );
    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: SET_UNSAVED_CHANNEL,
        payload: UnsavedPlaces,
        result: Schema.Void,
        handler: (places) => Ref.set(state.unsaved, places),
      }),
    );
    yield* app.on("browser-window-focus", clear);
    yield* app.on("before-quit", clear);
    yield* Effect.addFinalizer(() => Effect.sync(clear));
  },
);

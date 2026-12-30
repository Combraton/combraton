import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import { beforeEach, expect, vi } from "vite-plus/test";
import { it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";

const native = vi.hoisted(() => ({
  setBadgeCount: vi.fn(),
  setOverlayIcon: vi.fn(),
  isDestroyed: vi.fn(() => false),
  getFocusedWindow: vi.fn(() => null as object | null),
  image: { isEmpty: vi.fn(() => false) },
  createFromDataURL: vi.fn(),
  webContents: { send: vi.fn() },
  listeners: new Map<string, () => void>(),
}));
vi.mock("electron", () => ({
  app: {
    setBadgeCount: native.setBadgeCount,
    on: (event: string, listener: () => void) => native.listeners.set(event, listener),
    removeListener: (event: string) => native.listeners.delete(event),
  },
  BrowserWindow: {
    getFocusedWindow: native.getFocusedWindow,
    getAllWindows: () => [native],
  },
  nativeImage: { createFromDataURL: native.createFromDataURL },
}));

import * as DesktopState from "../../app/DesktopState.ts";
import * as ElectronApp from "../../electron/ElectronApp.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import { installNotificationBadge } from "./notificationBadge.ts";

const badge = { count: 2, image: "data:image/png;base64,aGVsbG8=" };

beforeEach(() => {
  vi.clearAllMocks();
  native.getFocusedWindow.mockReturnValue(null);
  native.isDestroyed.mockReturnValue(false);
  native.image.isEmpty.mockReturnValue(false);
  native.createFromDataURL.mockReturnValue(native.image);
  native.setBadgeCount.mockImplementation(() => true);
  native.listeners.clear();
});

it.effect("validates IPC and clears on native focus, quit, and disposal", () =>
  Effect.gen(function* () {
    const handlers = new Map<string, DesktopIpc.DesktopIpcHandleListener>();
    yield* Effect.scoped(
      Effect.gen(function* () {
        yield* installNotificationBadge();
        const handler = handlers.get("desktop:set-notification-badge")!;
        const event = { sender: { id: 1 } };
        for (const invalid of [
          { ...badge, count: -1 },
          { ...badge, count: 0.5 },
          { ...badge, count: Infinity },
          { ...badge, image: "https://example.com/icon.png" },
          { ...badge, image: `data:image/png;base64,${"a".repeat(16_384)}` },
        ]) {
          yield* Effect.promise(() => expect(handler(event, invalid)).rejects.toBeDefined());
        }
        expect(native.setBadgeCount).not.toHaveBeenCalled();
        yield* Effect.promise(() => Promise.resolve(handler(event, badge)));
        expect(native.setBadgeCount).toHaveBeenLastCalledWith(2);
        native.listeners.get("browser-window-focus")!();
        expect(native.setBadgeCount).toHaveBeenLastCalledWith(0);
        expect(native.webContents.send).toHaveBeenCalledWith("desktop:set-notification-badge");
        native.getFocusedWindow.mockReturnValue({});
        yield* Effect.promise(() => Promise.resolve(handler(event, badge)));
        expect(native.setBadgeCount).toHaveBeenLastCalledWith(0);
        expect(native.webContents.send).toHaveBeenCalledTimes(2);
        yield* Effect.promise(() => Promise.resolve(handler(event, { count: 0, image: null })));
        expect(native.webContents.send).toHaveBeenCalledTimes(2);
        native.getFocusedWindow.mockReturnValue(null);
        yield* Effect.promise(() => Promise.resolve(handler(event, badge)));
        native.listeners.get("before-quit")!();
        expect(native.setBadgeCount).toHaveBeenLastCalledWith(0);
      }),
    ).pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provide([
        DesktopState.layer,
        ElectronApp.layer,
        DesktopIpc.layerTest({
          handle: (channel, handler) => {
            handlers.set(channel, handler);
          },
          removeHandler: (channel) => {
            handlers.delete(channel);
          },
          on: vi.fn(),
          removeAllListeners: vi.fn(),
        }),
      ]),
    );
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(0);
    expect(native.listeners.size).toBe(0);
    expect(handlers.size).toBe(0);
  }),
);

it.effect("keeps the number of things that wait on the icon, also after a look at the app", () => {
  const handlers = new Map<string, DesktopIpc.DesktopIpcHandleListener>();
  return Effect.gen(function* () {
    yield* installNotificationBadge();
    const send = (channel: string, payload: unknown) =>
      Effect.promise(() => Promise.resolve(handlers.get(channel)!({ sender: { id: 1 } }, payload)));
    const counts = (atWork: number, waiting: number) =>
      send("desktop:set-work-counts", { atWork, waiting, scheduled: 4 });

    yield* counts(2, 3);
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(3);
    expect(yield* Ref.get((yield* DesktopState.DesktopState).workCounts)).toEqual({
      atWork: 2,
      waiting: 3,
      scheduled: 4,
    });
    const places = ["Before a run in Fernpost", ""];
    yield* send("desktop:set-unsaved", places);
    // A name comes from outside: two lines, hidden signs, too long, or too many.
    for (const invalid of [
      true,
      ["Two\nlines"],
      ["Bell\u0007"],
      ["Turned\u202e"],
      ["Line\u2028"],
      ["x".repeat(201)],
      Array.from({ length: 51 }, () => "x"),
    ]) {
      yield* Effect.promise(() =>
        expect(
          Promise.resolve(handlers.get("desktop:set-unsaved")!({ sender: { id: 1 } }, invalid)),
        ).rejects.toBeDefined(),
      );
    }
    expect(yield* Ref.get((yield* DesktopState.DesktopState).unsaved)).toEqual(places);
    // Two chats with news come on top, and a look at the app takes only those away.
    yield* send("desktop:set-notification-badge", badge);
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(5);
    yield* counts(2, 1);
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(3);
    native.listeners.get("browser-window-focus")!();
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(1);
    // A page from before schedules says nothing of them. What waits still counts.
    yield* send("desktop:set-work-counts", { atWork: 1, waiting: 2 });
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(2);
    expect(yield* Ref.get((yield* DesktopState.DesktopState).workCounts)).toEqual({
      atWork: 1,
      waiting: 2,
      scheduled: 0,
    });
    yield* counts(0, 0);
    expect(native.setBadgeCount).toHaveBeenLastCalledWith(0);
    yield* Effect.promise(() =>
      expect(
        Promise.resolve(
          handlers.get("desktop:set-work-counts")!(
            { sender: { id: 1 } },
            { atWork: -1, waiting: 0, scheduled: 0 },
          ),
        ),
      ).rejects.toBeDefined(),
    );
  }).pipe(
    Effect.scoped,
    Effect.provideService(HostProcess.Platform, "darwin"),
    Effect.provide([
      DesktopState.layer,
      ElectronApp.layer,
      DesktopIpc.layerTest({
        handle: (channel, handler) => {
          handlers.set(channel, handler);
        },
        removeHandler: () => undefined,
        on: vi.fn(),
        removeAllListeners: vi.fn(),
      }),
    ]),
  );
});

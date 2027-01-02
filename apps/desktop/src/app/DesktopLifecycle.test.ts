import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import * as HostProcess from "@combraton-base/shared/HostProcess";

import type * as Electron from "electron";

import * as ElectronApp from "../electron/ElectronApp.ts";
import * as ElectronDialog from "../electron/ElectronDialog.ts";
import * as ElectronPowerMonitor from "../electron/ElectronPowerMonitor.ts";
import * as ElectronTheme from "../electron/ElectronTheme.ts";
import * as ElectronWindow from "../electron/ElectronWindow.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import * as DesktopLifecycle from "./DesktopLifecycle.ts";
import * as DesktopShutdown from "./DesktopShutdown.ts";
import * as DesktopState from "./DesktopState.ts";
import * as DesktopWindow from "../window/DesktopWindow.ts";

function layerElectronApp(
  appListeners: Map<string, (...args: readonly unknown[]) => void>,
  quit: Effect.Effect<void> = Effect.void,
  exit: (code: number) => Effect.Effect<void> = () => Effect.void,
  relaunch: (options: Electron.RelaunchOptions) => Effect.Effect<void> = () => Effect.void,
) {
  const registerListener = (eventName: string, listener: (...args: readonly unknown[]) => void) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        appListeners.set(eventName, listener);
      }),
      () =>
        Effect.sync(() => {
          appListeners.delete(eventName);
        }),
    ).pipe(Effect.asVoid);

  return Layer.succeed(ElectronApp.ElectronApp, {
    metadata: Effect.die("unexpected metadata read"),
    name: Effect.succeed("Combraton"),
    systemLocale: Effect.succeed("en-US"),
    preferredSystemLanguages: Effect.succeed(["en-US"]),
    whenReady: Effect.void,
    requestSingleInstanceLock: () => Effect.succeed(true),
    quit,
    exit,
    relaunch,
    setPath: () => Effect.void,
    setName: () => Effect.void,
    setAboutPanelOptions: () => Effect.void,
    setAppUserModelId: () => Effect.void,
    getAppMetrics: Effect.succeed([]),
    setAsDefaultProtocolClient: () => Effect.succeed(true),
    setDesktopName: () => Effect.void,
    setDockIcon: () => Effect.void,
    appendCommandLineSwitch: () => Effect.void,
    removeCommandLineSwitch: () => Effect.void,
    onBeforeQuitForUpdate: (listener) => registerListener("before-quit-for-update", listener),
    on: (eventName, listener) =>
      registerListener(eventName, listener as unknown as (...args: readonly unknown[]) => void),
  } satisfies ElectronApp.ElectronApp["Service"]);
}

const layerElectronTheme = Layer.succeed(ElectronTheme.ElectronTheme, {
  shouldUseDarkColors: Effect.succeed(false),
  setSource: () => Effect.void,
  onUpdated: () => Effect.void,
});

function layerElectronWindow(destroyAll: Effect.Effect<void> = Effect.void) {
  return Layer.succeed(ElectronWindow.ElectronWindow, {
    create: () => Effect.die("unexpected window creation"),
    main: Effect.die("unexpected main window read"),
    currentMainOrFirst: Effect.die("unexpected current window read"),
    focusedMainOrFirst: Effect.die("unexpected focused window read"),
    setMain: () => Effect.void,
    clearMain: () => Effect.void,
    prepareReveal: () => Effect.succeed(false),
    reveal: () => Effect.void,
    sendAll: () => Effect.void,
    destroyAll,
    syncAllAppearance: () => Effect.void,
  });
}

function layerElectronDialog(
  showMessageBox?: ElectronDialog.ElectronDialog["Service"]["showMessageBox"],
) {
  return Layer.mock(ElectronDialog.ElectronDialog)(showMessageBox ? { showMessageBox } : {});
}

function layerPowerMonitor(
  onSimpleEvent: ElectronPowerMonitor.ElectronPowerMonitor["Service"]["onSimpleEvent"] = () =>
    Effect.void,
) {
  return Layer.mock(ElectronPowerMonitor.ElectronPowerMonitor)({ onSimpleEvent });
}

function layerDesktopWindow(
  input: {
    readonly activate?: Effect.Effect<void>;
    readonly flushMainWindowBounds?: Effect.Effect<void>;
  } = {},
) {
  return Layer.succeed(DesktopWindow.DesktopWindow, {
    createMain: Effect.die("unexpected window creation"),
    ensureMain: Effect.die("unexpected window creation"),
    revealOrCreateMain: Effect.die("unexpected window creation"),
    activate: input.activate ?? Effect.void,
    createMainIfBackendReady: Effect.void,
    showConnectingSplash: Effect.void,
    handleBackendReady: () => Effect.void,
    handleBackendNotReady: Effect.void,
    flushMainWindowBounds: input.flushMainWindowBounds ?? Effect.void,
    prepareCaptureReveal: Effect.void,
    dispatchMenuAction: () => Effect.void,
    dispatchSnapShotEvent: () => Effect.void,
    zoomMain: () => Effect.void,
    allowThreadPopout: () => Effect.void,
    revealThreadPopout: () => Effect.void,
    threadPopout: () => Effect.succeedNone,
    runMainContentsCommand: () => Effect.void,
    syncAppearance: Effect.void,
  });
}

describe("DesktopLifecycle", () => {
  it.effect.each(["darwin"] satisfies ReadonlyArray<NodeJS.Platform>)(
    "lets the updater's quit event proceed on %s",
    (platform) => {
      const appListeners = new Map<string, (...args: readonly unknown[]) => void>();
      let windowsDestroyed = false;
      const layerEnvironment = Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
        platform,
        isDevelopment: false,
        appImagePath: Option.none(),
      } as DesktopEnvironment.DesktopEnvironment["Service"]);

      const layer = DesktopLifecycle.layer.pipe(
        Layer.provideMerge(layerElectronApp(appListeners)),
        Layer.provideMerge(layerElectronTheme),
        Layer.provideMerge(
          layerElectronWindow(
            Effect.sync(() => {
              windowsDestroyed = true;
            }),
          ),
        ),
        Layer.provideMerge(layerDesktopWindow()),
        Layer.provideMerge(layerEnvironment),
        Layer.provideMerge(DesktopShutdown.layer),
        Layer.provideMerge(DesktopState.layer),
        Layer.provideMerge(layerElectronDialog()),
        Layer.provideMerge(layerPowerMonitor()),
      );

      return Effect.scoped(
        Effect.gen(function* () {
          const lifecycle = yield* DesktopLifecycle.DesktopLifecycle;
          yield* lifecycle.register;
          // No question of ours either: the dialog of this test fails when it is asked.
          const { workCounts } = yield* DesktopState.DesktopState;
          yield* Ref.set(workCounts, { atWork: 1, waiting: 0, scheduled: 1 });

          appListeners.get("before-quit-for-update")?.();
          yield* Effect.yieldNow;

          let prevented = false;
          const event = {
            preventDefault: () => {
              prevented = true;
            },
          } as Electron.Event;
          appListeners.get("before-quit")?.(event);

          assert.isFalse(
            prevented,
            "cancelling this event prevents the updater from completing its relaunch",
          );
          assert.isTrue(windowsDestroyed);

          const state = yield* DesktopState.DesktopState;
          assert.isTrue(yield* Ref.get(state.quitting));
          assert.isFalse(yield* Ref.get(state.quitClosedWindows));
        }),
      ).pipe(Effect.provide(layer));
    },
  );

  it.effect("destroys windows before waiting for backend shutdown", () =>
    Effect.gen(function* () {
      const appListeners = new Map<string, (...args: readonly unknown[]) => void>();
      const shutdownRequested = yield* Deferred.make<void>();
      const allowShutdown = yield* Deferred.make<void>();
      const quitRequested = yield* Deferred.make<void>();
      const events: string[] = [];

      const quit = Effect.sync(() => {
        events.push("quit");
      }).pipe(Effect.andThen(Deferred.succeed(quitRequested, undefined)), Effect.asVoid);
      const destroyAll = Effect.sync(() => {
        events.push("destroy");
      });
      const flushMainWindowBounds = Effect.sync(() => {
        events.push("flush");
      });

      const layerDesktopShutdown = Layer.succeed(DesktopShutdown.DesktopShutdown, {
        request: Effect.sync(() => {
          events.push("request");
        }).pipe(Effect.andThen(Deferred.succeed(shutdownRequested, undefined)), Effect.asVoid),
        awaitRequest: Deferred.await(shutdownRequested),
        markComplete: Deferred.succeed(allowShutdown, undefined).pipe(Effect.asVoid),
        awaitComplete: Deferred.await(allowShutdown),
        isComplete: Deferred.isDone(allowShutdown),
      });

      const layerEnvironment = Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
        platform: "darwin",
        isDevelopment: false,
      } as DesktopEnvironment.DesktopEnvironment["Service"]);

      const layer = DesktopLifecycle.layer.pipe(
        Layer.provideMerge(layerElectronApp(appListeners, quit)),
        Layer.provideMerge(layerElectronTheme),
        Layer.provideMerge(layerElectronWindow(destroyAll)),
        Layer.provideMerge(layerDesktopWindow({ flushMainWindowBounds })),
        Layer.provideMerge(layerEnvironment),
        Layer.provideMerge(layerDesktopShutdown),
        Layer.provideMerge(DesktopState.layer),
        Layer.provideMerge(layerElectronDialog()),
        Layer.provideMerge(layerPowerMonitor()),
      );

      yield* Effect.scoped(
        Effect.gen(function* () {
          const lifecycle = yield* DesktopLifecycle.DesktopLifecycle;
          yield* lifecycle.register;

          const event = { preventDefault: () => undefined } as Electron.Event;
          appListeners.get("before-quit")?.(event);

          yield* Deferred.await(shutdownRequested);
          const eventsBeforeCleanup = [...events];
          yield* Deferred.succeed(allowShutdown, undefined);
          yield* Deferred.await(quitRequested);

          assert.deepEqual(eventsBeforeCleanup, ["flush", "destroy", "request"]);
          assert.isTrue(yield* Ref.get((yield* DesktopState.DesktopState).quitClosedWindows));
          assert.deepEqual(events, ["flush", "destroy", "request", "quit"]);
        }),
      ).pipe(Effect.provide(layer));
    }),
  );

  it.effect("relaunches without the app link that launched it", () =>
    Effect.gen(function* () {
      const relaunched = yield* Deferred.make<Electron.RelaunchOptions>();
      const layerEnvironment = Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
        platform: "linux",
        isDevelopment: false,
      } as DesktopEnvironment.DesktopEnvironment["Service"]);
      const layer = DesktopLifecycle.layer.pipe(
        Layer.provideMerge(
          layerElectronApp(
            new Map(),
            Effect.void,
            () => Effect.void,
            (options) => Deferred.succeed(relaunched, options).pipe(Effect.asVoid),
          ),
        ),
        Layer.provideMerge(layerElectronTheme),
        Layer.provideMerge(layerElectronWindow()),
        Layer.provideMerge(layerDesktopWindow()),
        Layer.provideMerge(layerEnvironment),
        Layer.provideMerge(DesktopShutdown.layer),
        Layer.provideMerge(DesktopState.layer),
        Layer.provideMerge(layerElectronDialog()),
        Layer.provideMerge(layerPowerMonitor()),
      );

      const options = yield* Effect.gen(function* () {
        const lifecycle = yield* DesktopLifecycle.DesktopLifecycle;
        yield* (yield* DesktopShutdown.DesktopShutdown).markComplete;
        yield* lifecycle.relaunch("network access changed");
        return yield* Deferred.await(relaunched);
      }).pipe(
        Effect.provide(layer),
        Effect.provideService(HostProcess.ExecutablePath, "/opt/Combraton/combraton"),
        Effect.provideService(HostProcess.Arguments, [
          "/opt/Combraton/combraton",
          "--no-sandbox",
          "COMBRATON://pair?token=spent",
          "combraton://new?prompt=hello",
        ]),
      );

      assert.deepEqual(options, { execPath: "/opt/Combraton/combraton", args: ["--no-sandbox"] });
    }),
  );

  it.effect("exits on a repeated quit only once shutdown has stalled", () =>
    Effect.gen(function* () {
      const appListeners = new Map<string, (...args: readonly unknown[]) => void>();
      const exitCodes: number[] = [];
      const exit = (code: number) =>
        Effect.sync(() => {
          exitCodes.push(code);
        });
      const layerEnvironment = Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
        platform: "darwin",
        isDevelopment: false,
      } as DesktopEnvironment.DesktopEnvironment["Service"]);
      const layer = DesktopLifecycle.layer.pipe(
        Layer.provideMerge(layerElectronApp(appListeners, Effect.void, exit)),
        Layer.provideMerge(layerElectronTheme),
        Layer.provideMerge(layerElectronWindow()),
        Layer.provideMerge(layerDesktopWindow()),
        Layer.provideMerge(layerEnvironment),
        // Nothing marks this shutdown complete, so it stays pending.
        Layer.provideMerge(DesktopShutdown.layer),
        Layer.provideMerge(DesktopState.layer),
        Layer.provideMerge(layerElectronDialog()),
        Layer.provideMerge(layerPowerMonitor()),
      );

      yield* Effect.scoped(
        Effect.gen(function* () {
          const lifecycle = yield* DesktopLifecycle.DesktopLifecycle;
          yield* lifecycle.register;

          let prevented = 0;
          const event = {
            preventDefault: () => {
              prevented += 1;
            },
          } as Electron.Event;
          appListeners.get("before-quit")?.(event);
          appListeners.get("before-quit")?.(event);
          yield* TestClock.adjust("9999 millis");
          appListeners.get("before-quit")?.(event);
          assert.deepEqual(
            exitCodes,
            [],
            "a repeat before the threshold must not cut shutdown short",
          );

          yield* TestClock.adjust("1 millis");
          appListeners.get("before-quit")?.(event);

          assert.deepEqual(exitCodes, [0]);
          assert.equal(prevented, 4);
        }),
      ).pipe(Effect.provide(layer));
    }),
  );

  it.effect.each([
    {
      atWork: 1,
      unsaved: [],
      question:
        "1 run is at work. Quitting stops it. When you open Combraton again, it goes on or asks you to continue.",
    },
    {
      atWork: 2,
      unsaved: [],
      question:
        "2 runs are at work. Quitting stops them. When you open Combraton again, they go on or ask you to continue.",
    },
    {
      atWork: 0,
      unsaved: ["Before a run in Fernpost"],
      question: "Not saved yet: Before a run in Fernpost.",
    },
    {
      atWork: 0,
      unsaved: [""],
      isVisible: true,
      question: "Your last changes are not saved.",
    },
    {
      atWork: 1,
      unsaved: [""],
      question: "Your last changes are not saved.",
      detail:
        "1 run is at work. Quitting stops it. When you open Combraton again, it goes on or asks you to continue.",
    },
    {
      atWork: 0,
      scheduled: 2,
      unsaved: [],
      question: "2 schedules will not start while Combraton is closed.",
      detail: "What they miss is not made up for.",
    },
  ])("asks one question before a quit with $atWork at work, unsaved in $unsaved", (told) =>
    Effect.gen(function* () {
      const appListeners = new Map<string, (...args: readonly unknown[]) => void>();
      const asked: Electron.MessageBoxOptions[] = [];
      const answers = yield* Queue.unbounded<number>();
      const opacities: number[] = [];
      let quits = 0;
      let shows = 0;
      const window = { isVisible: () => told.isVisible ?? false } as Electron.BrowserWindow;
      const layer = DesktopLifecycle.layer.pipe(
        Layer.provideMerge(
          layerElectronApp(
            appListeners,
            Effect.sync(() => void (quits += 1)),
          ),
        ),
        Layer.provideMerge(layerElectronTheme),
        Layer.provideMerge(
          Layer.mock(ElectronWindow.ElectronWindow)({
            destroyAll: Effect.void,
            main: Effect.succeedSome(window),
            syncAllAppearance: (sync) =>
              sync({ setOpacity: (value: number) => void opacities.push(value) } as never, {
                titleBarOverlay: true,
              }),
          }),
        ),
        Layer.provideMerge(layerDesktopWindow({ activate: Effect.sync(() => void (shows += 1)) })),
        Layer.provideMerge(
          Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
            platform: "darwin",
            isDevelopment: false,
          } as DesktopEnvironment.DesktopEnvironment["Service"]),
        ),
        Layer.provideMerge(DesktopShutdown.layer),
        Layer.provideMerge(DesktopState.layer),
        Layer.provideMerge(layerPowerMonitor()),
        Layer.provideMerge(
          layerElectronDialog((options) =>
            Effect.sync(() => void asked.push(options)).pipe(
              Effect.andThen(Queue.take(answers)),
              Effect.map((response) => ({ response, checkboxChecked: false })),
            ),
          ),
        ),
      );

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* (yield* DesktopLifecycle.DesktopLifecycle).register;
          const state = yield* DesktopState.DesktopState;
          const { atWork, scheduled = 0 } = told;
          yield* Ref.set(state.workCounts, { atWork, waiting: 0, scheduled });
          yield* Ref.set(state.unsaved, told.unsaved);
          let held = 0;
          const quit = () =>
            appListeners.get("before-quit")?.({ preventDefault: () => void (held += 1) });
          const settle = Effect.repeat(Effect.yieldNow, { times: 10 });

          quit();
          quit();
          yield* settle;
          // The quit shortcut had made the window invisible, so it shows again with the question.
          assert.deepEqual(opacities, [1]);
          assert.deepEqual(
            asked.map(({ message, detail, buttons }) => [message, detail, buttons]),
            [
              [
                told.question,
                told.detail,
                [told.unsaved.length > 0 ? "Quit without saving" : "Quit", "Cancel"],
              ],
            ],
          );
          // Enter quits, but not when words would be lost.
          assert.equal(asked[0]?.defaultId, told.unsaved.length > 0 ? 1 : 0);
          assert.equal(asked[0]?.cancelId, 1);
          yield* Queue.offer(answers, 1);
          yield* settle;
          assert.equal(quits, 0);
          assert.isFalse(yield* Ref.get(state.quitting));
          // A window that was closed on a Mac is only hidden. It comes back to show what to save.
          const comesBack = told.unsaved.length > 0 && told.isVisible !== true ? 1 : 0;
          assert.equal(shows, comesBack);

          quit();
          yield* Queue.offer(answers, 0);
          yield* settle;
          assert.equal(quits, 1);
          assert.equal(shows, comesBack);
          assert.equal(asked.length, 2);
          // The app quits again, and this time goes through with it.
          quit();
          yield* settle;
          assert.isTrue(yield* Ref.get(state.quitting));
          assert.equal(asked.length, 2);
          assert.equal(held, 4);
        }),
      ).pipe(Effect.provide(layer));
    }),
  );

  it.effect.each([
    { after: "0 seconds", asks: 0 },
    { after: "59 seconds", asks: 0 },
    // A log out can be cancelled, and then the question comes again.
    { after: "61 seconds", asks: 1 },
  ] as const)(
    "on a quit $after after the Mac began to log out or shut down, asks $asks times",
    ({ after, asks }) =>
      Effect.gen(function* () {
        const appListeners = new Map<string, (...args: readonly unknown[]) => void>();
        const powerListeners = new Map<string, () => void>();
        let asked = 0;
        const layer = DesktopLifecycle.layer.pipe(
          Layer.provideMerge(layerElectronApp(appListeners, Effect.void)),
          Layer.provideMerge(layerElectronTheme),
          Layer.provideMerge(layerElectronWindow()),
          Layer.provideMerge(layerDesktopWindow()),
          Layer.provideMerge(
            Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
              platform: "darwin",
              isDevelopment: false,
            } as DesktopEnvironment.DesktopEnvironment["Service"]),
          ),
          Layer.provideMerge(DesktopShutdown.layer),
          Layer.provideMerge(DesktopState.layer),
          Layer.provideMerge(
            layerElectronDialog(() =>
              Effect.sync(() => void (asked += 1)).pipe(Effect.andThen(Effect.never)),
            ),
          ),
          Layer.provideMerge(
            layerPowerMonitor((name, listener) =>
              Effect.sync(() => void powerListeners.set(name, listener)),
            ),
          ),
        );

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* (yield* DesktopLifecycle.DesktopLifecycle).register;
            const state = yield* DesktopState.DesktopState;
            yield* Ref.set(state.workCounts, { atWork: 1, waiting: 0, scheduled: 1 });
            yield* Ref.set(state.unsaved, ["Before a run in Fernpost"]);
            const settle = Effect.repeat(Effect.yieldNow, { times: 10 });
            yield* settle;

            powerListeners.get("shutdown")!();
            yield* TestClock.adjust(after);
            appListeners.get("before-quit")?.({ preventDefault: () => undefined });
            yield* settle;

            assert.equal(asked, asks);
          }),
        ).pipe(Effect.provide(layer));
      }),
  );

  it.effect.each([
    { broken: "the dialog", syncAllAppearance: () => Effect.void },
    { broken: "a window", syncAllAppearance: () => Effect.die("Object has been destroyed") },
  ])("quits when $broken cannot show the question about schedules", ({ syncAllAppearance }) =>
    Effect.gen(function* () {
      const appListeners = new Map<string, (...args: readonly unknown[]) => void>();
      let quits = 0;
      const cannotShow = new ElectronDialog.ElectronDialogShowMessageBoxError({
        type: "question",
        titleLength: null,
        messageLength: 1,
        detailLength: null,
        buttonCount: 2,
        cause: "no screen",
      });
      const quit = Effect.sync(() => void (quits += 1));
      const layer = DesktopLifecycle.layer.pipe(
        Layer.provideMerge(layerElectronApp(appListeners, quit)),
        Layer.provideMerge(layerElectronTheme),
        Layer.provideMerge(
          Layer.mock(ElectronWindow.ElectronWindow)({ destroyAll: Effect.void, syncAllAppearance }),
        ),
        Layer.provideMerge(layerDesktopWindow()),
        Layer.provideMerge(
          Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
            platform: "darwin",
            isDevelopment: false,
          } as DesktopEnvironment.DesktopEnvironment["Service"]),
        ),
        Layer.provideMerge(DesktopShutdown.layer),
        Layer.provideMerge(DesktopState.layer),
        Layer.provideMerge(layerPowerMonitor()),
        Layer.provideMerge(layerElectronDialog(() => Effect.fail(cannotShow))),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* (yield* DesktopLifecycle.DesktopLifecycle).register;
          const state = yield* DesktopState.DesktopState;
          yield* Ref.set(state.workCounts, { atWork: 0, waiting: 0, scheduled: 1 });

          appListeners.get("before-quit")?.({ preventDefault: () => undefined });
          yield* Effect.repeat(Effect.yieldNow, { times: 10 });
          assert.equal(quits, 1);
          // The app quits again, and nothing holds this one back.
          appListeners.get("before-quit")?.({ preventDefault: () => undefined });
          yield* Effect.repeat(Effect.yieldNow, { times: 10 });
          assert.isTrue(yield* Ref.get(state.quitting));
        }),
      ).pipe(Effect.provide(layer));
    }),
  );
});

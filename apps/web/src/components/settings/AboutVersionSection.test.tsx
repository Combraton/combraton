import { RegistryProvider } from "@effect/atom-react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { DesktopUpdateState } from "@combraton-base/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

// The page brings most of the app's code, and its first load can take longer than one test may. So
// it is loaded here once, and each test loads it again for its own window, which is quick.
import "./SettingsPanels";

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const state = (enabled: boolean): DesktopUpdateState => ({
  enabled,
  status: enabled ? "idle" : "disabled",
  channel: "latest",
  currentVersion: "0.1.0",
  hostArch: "arm64",
  appArch: "arm64",
  runningUnderArm64Translation: false,
  availableVersion: null,
  downloadedVersion: null,
  releaseNotes: [],
  omittedReleaseCount: 0,
  downloadPercent: null,
  checkedAt: null,
  message: enabled ? null : "Combraton does not update itself.",
  errorContext: null,
  canRetry: false,
});

/** The About page as the desktop app (`update` given) or a browser (`null`) draws it. */
async function aboutPage(update: DesktopUpdateState | null) {
  // Any call the page makes while it loads is answered with nothing.
  const bridge = new Proxy(
    { onUpdateState: () => () => {}, getLocalEnvironmentEnabled: () => true },
    { get: (known, name) => Reflect.get(known, name) ?? (() => null) },
  );
  vi.stubGlobal("window", {
    ...(update === null ? {} : { desktopBridge: bridge }),
    location: new URL("http://localhost/"),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const { AboutSettingsPanel } = await import("./SettingsPanels");
  const { desktopUpdateStateAtom } = await import("../../state/desktopUpdate");
  const router = createRouter({
    routeTree: createRootRoute({ component: AboutSettingsPanel }),
    history: createMemoryHistory(),
  });
  await router.load();
  return renderToStaticMarkup(
    <RegistryProvider initialValues={[[desktopUpdateStateAtom, AsyncResult.success(update)]]}>
      <RouterProvider router={router} />
    </RegistryProvider>,
  );
}

it("offers no update check and no update track in a desktop app without an updater", async () => {
  const page = await aboutPage(state(false));

  expect(page).toContain("Combraton does not update itself.");
  expect(page).not.toContain("Check for Updates");
  expect(page).not.toContain("Update track");
});

it("keeps both in a desktop app with an updater", async () => {
  const page = await aboutPage(state(true));

  expect(page).toContain("Check for Updates");
  expect(page).toContain("Update track");
});

it("shows a browser the version alone, as before", async () => {
  const page = await aboutPage(null);

  expect(page).toContain("Current version of the application.");
  expect(page).not.toContain("Check for Updates");
  expect(page).not.toContain("Update track");
});

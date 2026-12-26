import { expect, it, vi } from "vite-plus/test";

// The desktop app's updater is off, so its About page shows no update track to find.
it("offers no update track in the desktop app's settings search", async () => {
  // How the page knows it runs in the desktop app. It is read once, when the module loads.
  vi.stubGlobal("window", {
    desktopBridge: { getAppBranding: () => null },
    location: new URL("http://localhost/"),
  });
  const { isElectron } = await import("../env");
  const { settingsForThisPlatform } = await import("../components/settings/settingsSearch");
  const item = {
    id: "update-track",
    title: "Update track",
    to: "/settings/about",
    releaseChannelOnly: true,
  } as const;

  expect(isElectron).toBe(true);
  expect(settingsForThisPlatform([item])).toEqual([]);
});

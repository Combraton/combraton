import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { hasCloudPublicConfig, resolveCloudPublicConfig } from "./publicConfig.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const connectConfig = {
  clerkPublishableKey: `pk_live_${btoa("clerk.example.com$")}`,
  clerkJwtTemplate: "combraton-relay",
  relayUrl: "https://relay.example.test",
};
const nothing = {
  clerkPublishableKey: null,
  clerkJwtTemplate: null,
  relayUrl: null,
  relayTracing: { tracesUrl: null, tracesDataset: null, tracesToken: null },
};

describe("hasCloudPublicConfig", () => {
  it("stays off whatever the build, the environment or the desktop app says", () => {
    vi.stubGlobal("window", { desktopBridge: { connectConfig } });
    expect(resolveCloudPublicConfig()).toEqual(nothing);
    expect(hasCloudPublicConfig()).toBe(false);

    vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", connectConfig.clerkPublishableKey);
    vi.stubEnv("VITE_CLERK_JWT_TEMPLATE", connectConfig.clerkJwtTemplate);
    vi.stubEnv("VITE_COMBRATON_RELAY_URL", connectConfig.relayUrl);
    vi.stubEnv("VITE_RELAY_OTLP_TRACES_URL", "https://traces.example.test/v1/traces");
    vi.stubEnv("VITE_RELAY_OTLP_TRACES_DATASET", "relay-test");
    vi.stubEnv("VITE_RELAY_OTLP_TRACES_TOKEN", "test-token");
    expect(resolveCloudPublicConfig()).toEqual(nothing);
    expect(hasCloudPublicConfig()).toBe(false);
  });

  describe("browser origins", () => {
    const configured = { ...nothing, ...connectConfig };

    it.each(["https://example.com", "https://nightly.app.example.com:443"])(
      "enables production auth on the configured root and subdomains: %s",
      (origin) => {
        vi.stubGlobal("window", { location: new URL(origin) });

        expect(hasCloudPublicConfig(configured)).toBe(true);
      },
    );

    it.each(["http://localhost:3773", "https://machine.example.ts.net"])(
      "disables production auth on private browser origins: %s",
      (origin) => {
        vi.stubGlobal("window", { location: new URL(origin) });

        expect(hasCloudPublicConfig(configured)).toBe(false);
      },
    );

    it("keeps production keys available in the Electron auth shell", () => {
      vi.stubGlobal("window", { location: new URL("file:///app/index.html"), desktopBridge: {} });

      expect(hasCloudPublicConfig(configured)).toBe(true);
    });
  });
});

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { buildConnectCliClerkAuthorizeUrl, connectCliSignInRedirectUrl } from "./connectCliAuth";

const TEST_PUBLISHABLE_KEY = `pk_test_${btoa("witty-mole-42.clerk.accounts.dev$")}`;

describe("connectCliAuth", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("signs in to no account, whatever the build was given", () => {
    vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", TEST_PUBLISHABLE_KEY);
    vi.stubEnv("VITE_CLERK_CLI_OAUTH_CLIENT_ID", "oauthapp_123");
    const request = { state: "state-1", challenge: "challenge-1", loopbackPort: 34338 };

    expect(buildConnectCliClerkAuthorizeUrl(request)).toBeNull();
    expect(connectCliSignInRedirectUrl(request, "https://app.example.test/connect")).toBe(
      "https://app.example.test/connect",
    );
  });
});

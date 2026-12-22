import { describe, expect, it } from "@effect/vitest";

import { webhookAddress } from "./webhookAddress.ts";

const endpoint = { path: "/hooks/task/token", url: null, hasSecret: false };

describe("webhookAddress", () => {
  it("never sends the person to T3 Connect for a public address", () => {
    const notes = [null, "http://localhost:3773", "https://computer.example.ts.net"].map(
      (httpBaseUrl) => webhookAddress(endpoint, httpBaseUrl).note,
    );

    expect(notes).toEqual([
      "Add this path to this environment's address.",
      "Only this computer can call this address.",
      "Works wherever this environment's address is reachable, for example over Tailscale or your own proxy.",
    ]);
  });
});

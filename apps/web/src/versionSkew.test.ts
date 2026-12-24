import type { ServerConfig } from "@combraton-base/contracts";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const branding = vi.hoisted(() => ({ APP_VERSION: "0.0.34" }));
vi.mock("./branding", () => branding);
import {
  manualServerUpdateCommand,
  resolveServerConfigVersionMismatch,
  resolveVersionMismatch,
} from "./versionSkew";

const MISMATCH_HINT =
  "Version mismatch. Try syncing the client and server to the same Combraton version.";

describe("versionSkew", () => {
  it("offers no update for a machine that runs an older version", () => {
    const older = { environment: { serverVersion: "0.0.1" } } as ServerConfig;

    expect(resolveServerConfigVersionMismatch(older)).toBeNull();
  });

  it("updates only the proven install and safely quotes its paths", () => {
    expect(manualServerUpdateCommand("0.0.45", { kind: "npm-global", prefix: "/opt/node" })).toBe(
      "npm install --global --prefix '/opt/node' combraton@0.0.45",
    );
    expect(
      manualServerUpdateCommand("0.0.45", { kind: "npm-global", prefix: "/opt/maria's node" }),
    ).toBe("npm install --global --prefix '/opt/maria'\\''s node' combraton@0.0.45");
    expect(
      manualServerUpdateCommand("0.0.45", {
        kind: "combraton-launcher",
        launcher: "combraton",
        baseDir: "/home/u/.combraton",
      }),
    ).toBe("'combraton' update --base-dir '/home/u/.combraton' 0.0.45");
    expect(
      manualServerUpdateCommand("0.0.45", {
        kind: "combraton-launcher",
        launcher: "/opt/maria's bin/combraton",
        baseDir: "/data/combraton home",
      }),
    ).toBe("'/opt/maria'\\''s bin/combraton' update --base-dir '/data/combraton home' 0.0.45");
  });
  beforeEach(() => {
    branding.APP_VERSION = "0.0.34";
  });

  it("returns a mismatch when the server is behind the client", () => {
    expect(resolveVersionMismatch("0.0.33")).toEqual({
      clientVersion: "0.0.34",
      serverVersion: "0.0.33",
      hint: MISMATCH_HINT,
    });
  });

  it("does not warn when the server is ahead of the client", () => {
    expect(resolveVersionMismatch("0.0.35")).toBeNull();
    expect(resolveVersionMismatch("9.9.9")).toBeNull();
  });

  it.each(["0.0.34-nightly.20260823.1124"])(
    "warns when nightly server %s is behind a nightly client on the same release",
    (serverVersion) => {
      branding.APP_VERSION = "0.0.34-nightly.20260824.1125";

      expect(resolveVersionMismatch(serverVersion)).toEqual({
        clientVersion: "0.0.34-nightly.20260824.1125",
        serverVersion,
        hint: MISMATCH_HINT,
      });
    },
  );
});

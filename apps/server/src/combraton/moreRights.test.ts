import { describe, expect, it } from "@effect/vitest";

import { moreRights } from "./moreRights.ts";

const known = [
  "command",
  "cwd",
  "kind",
  "environmentId",
  "reason",
  "additionalPermissions",
  "networkApprovalContext",
  "proposedNetworkPolicyAmendments",
];
const plain = { command: "npm install", cwd: "/a", kind: "command", environmentId: "local" };
const wants = (more: object) => moreRights({ ...plain, ...more }, known);
const rights = (additionalPermissions: object) => wants({ additionalPermissions });
const special = (value: object) => ({ access: "write", path: { type: "special", value } });
const cannotSay = "do something more that Combraton cannot name. Look into its chat first.";

describe("what a request wants beyond its command", () => {
  it("is nothing for a plain one, also when Codex offers a rule for later", () => {
    expect(wants({ reason: "Why not?", additionalPermissions: null })).toEqual([]);
    const later = [{ host: "example.com", action: "allow" }];
    expect(wants({ proposedNetworkPolicyAmendments: later })).toEqual([]);
    expect(moreRights(undefined, known)).toEqual([]);
  });

  it("names files and the network, each once", () => {
    expect(
      rights({
        fileSystem: {
          read: ["/etc"],
          write: ["/out"],
          entries: [
            { access: "read", path: { type: "path", path: "/etc" } },
            { access: "write", path: { type: "glob_pattern", pattern: "**/*.db" } },
            { access: "deny", path: { type: "path", path: "/secret" } },
          ],
        },
        network: { enabled: true },
      }),
    ).toEqual([
      "read /etc",
      "change /out",
      "change every place that fits **/*.db",
      "use the network",
    ]);
  });

  it.each([
    [{ kind: "root" }, "change every folder of this computer"],
    [{ kind: "minimal" }, "change the folders of the system"],
    [{ kind: "tmpdir" }, "change the folder for temporary files"],
    [{ kind: "slash_tmp" }, "change /tmp"],
    [{ kind: "project_roots" }, "change the whole project"],
    [{ kind: "project_roots", subpath: "docs" }, "change docs in the project"],
    [{ kind: "unknown", path: ":new", subpath: "a" }, "change :new/a"],
  ])("names the place %j", (value, words) => {
    expect(rights({ fileSystem: { entries: [special(value)] } })).toEqual([words]);
  });

  it("names a place in the network and another computer", () => {
    const networkApprovalContext = { host: "example.com", protocol: "https" };
    expect(wants({ networkApprovalContext })).toEqual(["reach example.com over https"]);
    expect(wants({ environmentId: "cloud" })).toEqual(["run this on another computer"]);
  });

  it.each([
    ["rights without a word about them", { additionalPermissions: {} }],
    ["rights that are new", { additionalPermissions: { camera: true } }],
    ["rights that are no object", { additionalPermissions: "all" }],
    ["a network that is new", { networkApprovalContext: { host: "a" } }],
    ["another kind of request", { kind: "writeStdin" }],
    ["a field that nobody here knows", { sandbox: "none" }],
  ])("says that it cannot name %s", (_, more) => {
    expect(wants(more)).toEqual([cannotSay]);
  });
});

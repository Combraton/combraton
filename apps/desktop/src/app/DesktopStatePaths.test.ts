// oxlint-disable effecttsgo/node-builtin-import -- makes real folders and links for a path check
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { t3DataFolderRefusal } from "@combraton-base/shared/t3DataFolder";
import * as Option from "effect/Option";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { dataFolderRefusal } from "./DesktopStatePaths.ts";

// The folder we stay out of, as the refusal itself names it.
const theirs = /inside the (\S+) folder/.exec(t3DataFolderRefusal("x"))?.[1] ?? "";

const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-desktop-home-"));
NodeFS.mkdirSync(NodePath.join(home, theirs));
NodeFS.symlinkSync(NodePath.join(home, theirs), NodePath.join(home, "link"));
afterAll(() => NodeFS.rmSync(home, { recursive: true, force: true }));

const refusalFor = (combratonHome: Option.Option<string>) =>
  dataFolderRefusal({ homeDirectory: home, joinPath: NodePath.join, combratonHome });

/** A data folder of its own, in which `way` is a link to `target` in upstream's folder. */
function dataFolderWithLink(way: string, target: string) {
  const folder = NodeFS.mkdtempSync(NodePath.join(home, "data-"));
  NodeFS.mkdirSync(NodePath.dirname(NodePath.join(folder, way)), { recursive: true });
  NodeFS.symlinkSync(NodePath.join(home, theirs, target), NodePath.join(folder, way));
  return folder;
}

describe("dataFolderRefusal", () => {
  it("accepts our own folder and any other one", () => {
    expect(theirs.startsWith(".")).toBe(true);
    expect(refusalFor(Option.none())).toBeUndefined();
    expect(refusalFor(Option.some(NodePath.join(home, "elsewhere")))).toBeUndefined();
  });

  it.each([theirs, NodePath.join(theirs.toUpperCase(), "userdata"), "link"])(
    "refuses a way into upstream's folder: %s",
    (way) => {
      const folder = NodePath.join(home, way);

      expect(refusalFor(Option.some(` ${folder} `))).toContain(
        `COMBRATON_HOME points to ${folder}, which is inside`,
      );
    },
  );

  // Each is a place this app reads or writes before the server can refuse it. Most of the targets
  // are not there: a link that leads nowhere yet would still be written through.
  it.each([
    ["userdata", "userdata"],
    ["dev", "dev"],
    ["userdata/logs", "userdata/logs"],
    ["userdata/logs/server-child.log", "userdata/logs/server-child.log"],
    ["userdata/desktop-settings.json", "userdata/desktop-settings.json"],
    ["userdata/client-settings.json", "userdata/client-settings.json"],
    ["bin", "bin"],
    ["ssh-launch/key/pid", "ssh-launch/key/pid"],
  ])("refuses a data folder where %s is a link into upstream's", (way, target) => {
    const folder = dataFolderWithLink(way, target);

    expect(refusalFor(Option.some(folder))).toContain(`${NodePath.join(folder, way)} is inside`);
  });

  it("follows a linked folder of ours to a link that leads into upstream's", () => {
    const elsewhere = dataFolderWithLink("logs", "userdata/logs");
    const folder = NodeFS.mkdtempSync(NodePath.join(home, "data-"));
    NodeFS.symlinkSync(elsewhere, NodePath.join(folder, "userdata"));

    expect(refusalFor(Option.some(folder))).toContain(
      `${NodePath.join(folder, "userdata", "logs")} is inside`,
    );
  });

  it("accepts links that stay outside, also one that leads back to where it is", () => {
    const folder = NodeFS.mkdtempSync(NodePath.join(home, "data-"));
    NodeFS.mkdirSync(NodePath.join(folder, "userdata"));
    NodeFS.symlinkSync(folder, NodePath.join(folder, "userdata", "back"));
    NodeFS.symlinkSync(NodePath.join(home, "nothing"), NodePath.join(folder, "bin"));

    expect(refusalFor(Option.some(folder))).toBeUndefined();
  });
});

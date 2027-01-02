// oxlint-disable effecttsgo/node-builtin-import -- makes real files to search
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, assert, describe, it } from "vite-plus/test";

import { buildersFolders, filesThatName, rustFlagsWithout } from "./private-paths.ts";

const scratch = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-private-paths-"));
afterAll(() => NodeFS.rmSync(scratch, { recursive: true, force: true }));

describe("buildersFolders", () => {
  it("names the home folder and the checkout", () => {
    assert.deepStrictEqual(buildersFolders("/work/combraton", "/Users/ada"), [
      "/Users/ada",
      "/work/combraton",
    ]);
  });

  it("names the whole drive when the checkout is on another one", () => {
    assert.deepStrictEqual(buildersFolders("/Volumes/Ada SSD/code/combraton", "/Users/ada"), [
      "/Users/ada",
      "/Volumes/Ada SSD",
    ]);
  });
});

describe("rustFlagsWithout", () => {
  it("keeps a folder with a space in one flag", () => {
    assert.deepStrictEqual(rustFlagsWithout(["/Users/ada", "/Volumes/Ada SSD"]).split("\u001f"), [
      "--remap-path-prefix=/Users/ada=/build",
      "--remap-path-prefix=/Volumes/Ada SSD=/build",
    ]);
  });
});

describe("filesThatName", () => {
  it("finds a folder between other bytes, in a deeper file and in a web address", () => {
    const app = NodePath.join(scratch, "Combraton.app");
    NodeFS.mkdirSync(NodePath.join(app, "Resources"), { recursive: true });
    const write = (name: string, content: string) =>
      NodeFS.writeFileSync(NodePath.join(app, name), content);
    write("program", "\u0000\u0001/Users/ada/.cargo/lib.rs\u0000");
    write("Resources/cache", "file:///Volumes/Ada%20SSD/stage/app.asar");
    write("Resources/clean", "file:///Volumes/build/app.asar and /Users/runner");

    assert.sameMembers(filesThatName(app, ["/Users/ada", "/Volumes/Ada SSD"]), [
      "program",
      NodePath.join("Resources", "cache"),
    ]);
  });
});

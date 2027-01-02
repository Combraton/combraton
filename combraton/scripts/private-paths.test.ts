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
    assert.deepStrictEqual(buildersFolders("/work/combraton", ["/Users/ada", "/Users/ada"]), [
      "/Users/ada",
      "/work/combraton",
    ]);
  });

  it("names the whole drive when the checkout is on another one", () => {
    assert.deepStrictEqual(buildersFolders("/Volumes/Ada SSD/code/combraton", ["/Users/ada"]), [
      "/Users/ada",
      "/Volumes/Ada SSD",
    ]);
  });

  it("names the real home folder too when HOME says another one", () => {
    assert.deepStrictEqual(buildersFolders("/work/combraton", ["/tmp/home", "/Users/ada"]), [
      "/tmp/home",
      "/Users/ada",
      "/work/combraton",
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
  const names = ["/Users/ada", "/Volumes/Ada SSD"];
  const app = NodePath.join(scratch, "Combraton.app");
  NodeFS.mkdirSync(NodePath.join(app, "Resources"), { recursive: true });
  const write = (name: string, content: string | Buffer) =>
    NodeFS.writeFileSync(NodePath.join(app, name), content);

  it("finds a folder between other bytes, in a deeper file and in a web address", () => {
    write("program", "\u0000\u0001/Users/ada/.cargo/lib.rs\u0000");
    write("Resources/cache", "file:///Volumes/Ada%20SSD/stage/app.asar");
    write("Resources/clean", "file:///Volumes/build/app.asar and /Users/runner");

    assert.sameMembers(filesThatName(app, names), ["program", NodePath.join("Resources", "cache")]);
  });

  it("finds a folder that is written with two bytes for each sign, in either order", () => {
    const folder = NodePath.join(app, "two bytes");
    NodeFS.mkdirSync(folder);
    const text = Buffer.from("at /Volumes/Ada SSD/stage", "utf16le");
    write("two bytes/little", text);
    write("two bytes/big", Buffer.from(text).swap16());
    write("two bytes/clean", Buffer.from("at /Volumes/build/stage", "utf16le"));

    assert.sameMembers(filesThatName(folder, names), ["little", "big"]);
  });

  it("finds a folder in the target of a link, and does not follow the link", () => {
    const folder = NodePath.join(app, "links");
    NodeFS.mkdirSync(folder);
    NodeFS.symlinkSync("/Users/ada/stage/library", NodePath.join(folder, "private"));
    NodeFS.symlinkSync("../program", NodePath.join(folder, "clean"));

    // Windows keeps the target with its own slashes.
    const own = names.map((name) => NodePath.normalize(name));
    assert.deepStrictEqual(filesThatName(folder, own), ["private"]);
  });
});

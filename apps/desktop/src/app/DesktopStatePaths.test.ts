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
});

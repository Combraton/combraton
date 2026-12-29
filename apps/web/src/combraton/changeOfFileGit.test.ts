// The lines of each file of an answer, from what git really writes. A file can hold lines that look like
// the head of another file, and nothing of either may get lost by that.
// oxlint-disable effecttsgo/node-builtin-import -- the test makes a real repository
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { ThreadId } from "@combraton-base/contracts";
import { placesOf } from "@combraton/web/patch-rows";
import { describe, expect, it } from "vite-plus/test";

import { changeOfFile } from "./changeOfFile";

const settings = ["core.autocrlf=false", "commit.gpgsign=false", "user.name=A", "user.email=a@b.c"];
const plain = settings.flatMap((one) => ["-c", one]);

/** A repository with these files, after somebody changed them. */
function changed(
  before: Readonly<Record<string, string>>,
  change: (write: (name: string, text: string) => void, folder: string) => void,
) {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "change-of-file-"));
  const git = (...args: readonly string[]) =>
    NodeChildProcess.execFileSync("git", [...plain, ...args], { cwd: folder, encoding: "utf8" });
  const write = (name: string, text: string) =>
    NodeFS.writeFileSync(NodePath.join(folder, name), text);
  git("init", "--quiet");
  for (const [name, text] of Object.entries(before)) write(name, text);
  git("add", "--all");
  git("commit", "--quiet", "-m", "Before");
  change(write, folder);
  git("add", "--all");
  const diff = (...names: readonly string[]) =>
    git("diff", "--cached", "--no-color", "--no-ext-diff", "--", ...names);
  const all = {
    threadId: ThreadId.make("chat"),
    fromTurnCount: 0,
    toTurnCount: 1,
    diff: diff(),
  };
  return {
    diff,
    of: (path: string, [added, removed] = [1, 1]) => changeOfFile(all, { path, added, removed }),
    [Symbol.dispose]: () => NodeFS.rmSync(folder, { recursive: true, force: true }),
  };
}

const linesOf = (patch: string | null, sign: string) =>
  placesOf(patch ?? "").flatMap(({ lines }) =>
    lines.filter((line) => line.sign === sign).map(({ text }) => text),
  );

describe("a line that looks like the head of another file", () => {
  it.each([
    ["nothing", ""],
    ["a carriage return", "x\r"],
    ["a line separator", "x\u2028"],
    ["a paragraph separator", "x\u2029"],
    ["a next line", "x\u0085"],
    ["a form feed", "x\f"],
    ["a vertical tab", "x\v"],
  ])("cuts no lines after %s", (_what, before) => {
    const heads = ["diff --git a/c.txt b/c.txt", "@@ -1 +1 @@", "++ b/c.txt", "-- a/c.txt"];
    const lines = [...heads.map((head) => `${before}${head}`), "the last one"];
    using files = changed({ "a.txt": "old\n", "c.txt": "one\n" }, (write) => {
      write("a.txt", lines.map((line) => `${line}\n`).join(""));
      write("c.txt", "two\n");
    });
    const a = files.of("a.txt");
    expect(a.patch).toBe(files.diff("a.txt"));
    expect(linesOf(a.patch, "+")).toEqual(lines);
    const c = files.of("c.txt");
    expect(c.patch).toBe(files.diff("c.txt"));
    expect([linesOf(c.patch, "-"), linesOf(c.patch, "+")]).toEqual([["one"], ["two"]]);
  });
});

describe("a file without lines", () => {
  it("says why, as git tells it", () => {
    using files = changed({ "a.png": "\0a" }, (write) => {
      write("a.png", "\0b");
      write("empty.txt", "");
    });
    expect(files.of("a.png", [0, 0]).note).toBe(
      "There are no lines to show, because it is not text.",
    );
    expect(files.of("empty.txt", [0, 0]).note).toBe("This file is new. Nothing is in it.");
    using less = changed({ "gone.txt": "" }, (_write, folder) =>
      NodeFS.rmSync(NodePath.join(folder, "gone.txt")),
    );
    expect(less.of("gone.txt", [0, 0])).toMatchObject({ how: "removed", note: "It was empty." });
  });

  // Windows has no such mode, and a link needs a right there.
  it.skipIf(NodePath.sep === "\\")(
    "is one that may be run now, and not one that became a link",
    () => {
      using files = changed({ "run.sh": "a\n", "a.txt": "secret\n" }, (_write, folder) => {
        NodeFS.chmodSync(NodePath.join(folder, "run.sh"), 0o755);
        NodeFS.rmSync(NodePath.join(folder, "a.txt"));
        NodeFS.symlinkSync("run.sh", NodePath.join(folder, "a.txt"));
      });
      expect(files.of("run.sh", [0, 0]).note).toBe("Its text is the same as before.");
      // Git writes such a file as one that went and one that came.
      const link = files.of("a.txt");
      expect(link).toMatchObject({ how: "changed", patch: files.diff("a.txt") });
      expect(linesOf(link.patch, "-")).toEqual(["secret"]);
      expect(linesOf(link.patch, "+")).toEqual(["run.sh"]);
    },
  );
});

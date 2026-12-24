import { describe, expect, it } from "@effect/vitest";

import { testsChanged } from "../src/not-proved.ts";
import { olderIn, receiptOf } from "../src/receipt.ts";
import { numbered, runRecord } from "./examples.ts";

const said = "Tests that were there before were changed in this run";

describe("what is not proved when a run changed tests", () => {
  it("names them, in the usual places and names of common languages", () => {
    const tests = [
      "test/split.test.mjs",
      "tests/helpers.py",
      "src/__tests__/a.tsx",
      "src/a.spec.ts",
      "split_test.go",
      "test_split.py",
      "spec/models/user_spec.rb",
      "src/SplitTest.java",
    ];
    for (const file of tests) {
      expect(testsChanged(["split.mjs", file])).toEqual([`${said}: ${file}.`]);
    }
  });

  it("says nothing of other files, also when their names come close", () => {
    const others = ["split.mjs", "latest.ts", "contest.py", "docs/api.spec.json", "test/README.md"];
    expect(testsChanged(others)).toEqual([]);
  });

  // As git writes it: the names of the two files first, then the lines after "@@".
  const patch = (...lines: readonly string[]) =>
    [
      "diff --git a/test/a.test.ts b/test/a.test.ts",
      "index 1111111..2222222 100644",
      "--- a/test/a.test.ts",
      "+++ b/test/a.test.ts",
      ...lines,
      "",
    ].join("\n");
  const namedAfter = (how: "added" | "changed" | "removed", text: string | null) => {
    const files = [{ path: "test/a.test.ts", how, patch: text }];
    return testsChanged(olderIn({ changes: { state: "", files } }));
  };
  const named = [`${said}: test/a.test.ts.`];
  const noLineEnd = "\\ No newline at end of file";

  it.each([
    ["a line went away", patch("@@ -1,2 +1 @@", " one", "-two")],
    ["a line was rewritten", patch("@@ -1 +1 @@", "-equal(a, 1)", "+equal(a, 2)")],
    ["a line that begins with two dashes went away", patch("@@ -1,2 +1 @@", " one", "--- note")],
    [
      "the last line was rewritten and got its line end",
      patch("@@ -1 +1 @@", "-two", noLineEnd, "+three"),
    ],
    ["git showed no lines", null],
  ])("names a test that was there before when %s", (_case, text) => {
    expect(namedAfter("changed", text)).toEqual(named);
  });

  it.each([
    ["only got new lines", patch("@@ -1 +1,2 @@", " one", "+two")],
    [
      "only got new lines after a last line without a line end",
      patch("@@ -1 +1,2 @@", "-one", noLineEnd, "+one", "+two"),
    ],
    [
      "got new lines before and after such a last line",
      patch("@@ -1 +1,3 @@", "-one", noLineEnd, "+new", "+one", "+two", noLineEnd),
    ],
    ["only got another mode", "diff --git a/a b/a\nold mode 100644\nnew mode 100755\n"],
  ])("does not name one that %s", (_case, text) => {
    expect(namedAfter("changed", text)).toEqual([]);
  });

  it("names a removed test, and never a new one", () => {
    expect(namedAfter("removed", "diff --git a/a b/a\ndeleted file mode 100644\n")).toEqual(named);
    expect(namedAfter("added", null)).toEqual([]);
  });

  it("says nothing where only the names of the files are known", () => {
    const receipt = receiptOf(runRecord(), numbered([]), ["test/split.test.mjs"]);
    expect(receipt.notProved.join(" ")).not.toContain(said);
  });
});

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

  it("counts a test that was changed or removed, and not a new one", () => {
    const files = (["added", "changed", "removed"] as const).map((how) => ({
      path: `test/${how}.test.ts`,
      how,
      patch: null,
    }));
    expect(testsChanged(olderIn({ changes: { state: "", files } }))).toEqual([
      `${said}: test/changed.test.ts, test/removed.test.ts.`,
    ]);
  });

  it("says nothing where only the names of the files are known", () => {
    const receipt = receiptOf(runRecord(), numbered([]), ["test/split.test.mjs"]);
    expect(receipt.notProved.join(" ")).not.toContain(said);
  });
});

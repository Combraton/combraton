import { describe, expect, it } from "@effect/vitest";

import { testsChanged } from "../src/not-proved.ts";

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
      expect(testsChanged(["split.mjs", file])).toEqual([
        `The tests were changed in this run: ${file}.`,
      ]);
    }
  });

  it("says nothing of other files, also when their names come close", () => {
    const others = ["split.mjs", "latest.ts", "contest.py", "docs/api.spec.json", "test/README.md"];
    expect(testsChanged(others)).toEqual([]);
  });
});

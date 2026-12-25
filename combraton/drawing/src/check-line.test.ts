import { expect, it } from "@effect/vitest";

import { checkLine } from "./check-line.ts";

const escape = String.fromCharCode(27);

// The outputs are what the programs really print.
it.each([
  [0, " Test Files  4 passed (4)\n      Tests  38 passed (38)\n", "38 tests passed."],
  [
    1,
    `${escape}[2m      Tests ${escape}[22m ${escape}[1m${escape}[31m1 failed${escape}[39m${escape}[22m | ${escape}[32m37 passed${escape}[39m (38)`,
    "1 of 38 tests failed.",
  ],
  [1, "Tests:       2 failed, 1 skipped, 5 passed, 8 total\n", "2 of 7 tests failed."],
  [
    101,
    "test result: FAILED. 3 passed; 1 failed; 0 ignored; finished in 0.00s",
    "1 of 4 tests failed.",
  ],
  [
    0,
    "test result: ok. 3 passed; 0 failed; 0 ignored\ntest result: ok. 2 passed; 0 failed",
    "5 tests passed.",
  ],
  [1, "========= 1 failed, 4 passed in 0.12s =========", "1 of 5 tests failed."],
  [0, "1 passed in 0.01s", "1 test passed."],
  [0, "ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\n", "2 tests passed."],
  [1, "# tests 3\n# pass 2\n# fail 1\n# cancelled 0\n", "1 of 3 tests failed."],
  [1, "# pass 0\n# fail 1\n", "1 of 1 tests failed."],
  [0, "I passed the salt. 12 failed attempts were found.", "The command passed."],
  [2, "error TS2322", "Failed with exit code 2."],
  // The exit code decides, whatever the output says.
  [1, "Tests  38 passed (38)", "Failed with exit code 1."],
  [0, "Tests  1 failed | 37 passed (38)", "The command passed."],
  [null, "", "Failed: the command did not run to its end."],
])("a command that ended with %s and printed %j", (exitCode, output, line) => {
  expect(checkLine(exitCode, output)).toBe(line);
});

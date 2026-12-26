// The report of a step and the report of a whole run hide the same things in the same output.
import { describe, expect, it } from "vite-plus/test";

import { runAt, step, work } from "../../examples/story.ts";
import { runReport } from "../log/run-report.ts";
import { debugReport } from "./debug-report.ts";

// Put together here, so that no file of ours holds anything that looks like a real key.
const rows = (count: number, row: (index: number) => string) =>
  Array.from({ length: count }, (_, index) => row(index));
const edge = (word: string) => ["-----", word, " PRIVATE ", "KEY", "-----"].join("");
const keyBody = rows(50, (index) => `MIIE+k/${index}Ab/cD+eF3g/Hi+7jK/Lm+nO9/pQrS`);
const failed = "1 of 38 tests failed";

const goal = "Fix the login";
const ofStep = (output: string) =>
  debugReport({
    goal,
    step: "Login tests",
    who: "a command",
    round: 1,
    state: "Failed",
    line: failed,
    warning: null,
    brief: null,
    command: { command: "npm test", exitCode: 1, output },
    problems: [],
    whole: true,
    versions: "Combraton 0.0.0",
    home: null,
  });
const ofRun = (output: string | null, hasLines = true) => {
  const event = { type: "check", stepId: "tests", round: 1, command: "npm test", exitCode: 1 };
  const shown = {
    ...event,
    milliseconds: 1,
    output: "the end",
    missing: 9,
    cutOff: false,
  } as const;
  const lines = [{ number: 1, at: "2026-12-25T10:00:00.000Z", event: { ...shown, type: "check" } }];
  return runReport({
    work: work("w", { goal }),
    run: runAt("Paused.", [step("tests", "failed", { line: failed })]),
    lines: hasLines ? (lines as Parameters<typeof runReport>[0]["lines"]) : null,
    output,
    versions: "Combraton 0.0.0",
    home: null,
  });
};

describe.each([
  ["a step", ofStep],
  ["a whole run", ofRun],
])("the report about %s", (_name, report) => {
  it("hides a value whose name stands on a line that is cut off", () => {
    const secret = ['"client_secret":', '"correct-horse-battery"'];
    const text = report([...secret, ...rows(39, (index) => `line ${index}`)].join("\n"));
    expect(text).toContain("line 38");
    expect(text).not.toContain("correct-horse");
  });

  it("hides a key that begins before the lines that are taken, and has no end", () => {
    const text = report([edge("BEGIN"), ...keyBody].join("\n"));
    expect(text).not.toContain("MIIE");
    expect(text).toContain(goal);
  });

  it("hides a key with its end, and nothing of what stands around the output", () => {
    const text = report([edge("BEGIN"), ...keyBody, edge("END"), "after the key"].join("\n"));
    expect(text).not.toContain("MIIE");
    for (const words of [goal, failed, "npm test", "after the key"]) {
      expect(text).toContain(words);
    }
    // The beginning of the key was never kept, only its end.
    const endOnly = report([...keyBody, edge("END"), "after the key"].join("\n"));
    expect(endOnly).not.toContain("MIIE");
    expect(endOnly).toContain(goal);
    expect(endOnly).toContain(failed);
  });
});

describe("the report about a run of which not all is known", () => {
  it("says that the output could not be read, and does not take the part that was cut", () => {
    const text = ofRun(null);
    expect(text).toContain("could not be read");
    expect(text).not.toContain("the end");
  });

  it("says that the log could not be read, and not that nothing failed", () => {
    expect(ofRun("", false)).toContain("The log of this run could not be read");
  });
});

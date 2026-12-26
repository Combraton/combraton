import { withoutSecrets } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { debugReport, type ReportFacts } from "./debug-report.ts";

// Put together here, so that no file of ours holds anything that looks like a real key or path.
const path = (...parts: string[]) => ["", ...parts].join("/");
const value = "Zq7Vn2Kd";

const facts: ReportFacts = {
  goal: "Retry failed pickup messages",
  step: "Build the retry queue",
  who: "Codex",
  round: 2,
  state: "Failed",
  line: "Codex ended with an error.",
  warning: null,
  brief: "Build it to the approved plan.",
  command: null,
  problems: [
    {
      kind: "command",
      subject: "npm test",
      exitCode: 1,
      output: "expected 1 text message, got 2",
      resetsAt: null,
    },
  ],
  versions: "Combraton 0.1.0, Codex 0.150.0",
  home: null,
  whole: true,
};

describe("the report to copy for debugging", () => {
  it("says the goal, the step, the brief, what failed, the last lines and the versions", () => {
    expect(debugReport(facts).split("\n")).toEqual([
      "Goal: Retry failed pickup messages",
      "Step: Build the retry queue (Codex), round 2",
      "State: Failed. Codex ended with an error.",
      "",
      "What it was told:",
      "Build it to the approved plan.",
      "",
      "What failed:",
      "- A command failed with exit code 1: npm test",
      "",
      "Last lines of the output:",
      "expected 1 text message, got 2",
      "",
      "Versions: Combraton 0.1.0, Codex 0.150.0",
    ]);
  });

  it("says when only a part of the chat was looked through", () => {
    expect(debugReport({ ...facts, whole: false })).toContain(
      "What failed, in the part of the chat that was loaded:\n- A command failed",
    );
  });

  it("takes only the end of a long output, and the command of a check with how it ended", () => {
    const output = Array.from({ length: 100 }, (_, at) => `line ${at + 1}`).join("\n");
    const report = debugReport({
      ...facts,
      problems: [],
      command: { command: "npm test", exitCode: null, output },
    });
    expect(report).toContain("- Command: npm test (did not run to its end)");
    expect(report).toContain("line 61\n");
    expect(report).not.toContain("line 60\n");
  });

  it("holds no home folder of anybody, on any of the three systems", () => {
    const at = [
      `at ${path("Users", "someone", "shop", "send.ts")}:3`,
      `at ${path("home", "someone", "shop")}`,
      "at C:\\Users\\someone\\shop",
      `in ${path("root", "shop")}`,
    ].join("\n");
    expect(withoutSecrets(at)).toBe(
      ["at ~/shop/send.ts:3", "at ~/shop", "at ~\\shop", "in ~/shop"].join("\n"),
    );
  });

  it.each([50, 25])("holds no line of a private key of %i lines, however it is cut", (count) => {
    const body = Array.from({ length: count }, (_, at) => `${value}${at}`);
    const log = Array.from({ length: 20 }, (_, at) => `log ${at}`);
    const output = ["-----BEGIN PRIVATE KEY-----", ...body, "-----END PRIVATE KEY-----", ...log];
    const report = debugReport({
      ...facts,
      problems: [],
      command: { command: "cat key.pem", exitCode: 1, output: output.join("\n") },
    });
    expect(report).not.toContain(value);
    expect(report).toContain("log 19");
  });
});

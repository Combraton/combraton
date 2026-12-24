import { describe, expect, it } from "@effect/vitest";

import { debugReport, type ReportFacts, withoutSecrets } from "./debug-report.ts";

// Put together here, so that no file of ours holds anything that looks like a real key or path.
const path = (...parts: string[]) => ["", ...parts].join("/");
const letters = "abcdefghijklmnopqrstuvwx";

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

  it.each([
    ["an API key", ["key sk", "ant", letters].join("-")],
    ["a GitHub token", ["using ghp", letters].join("_")],
    ["a bearer header", `Authorization: Bearer ${letters}`],
    ["a named secret", `STRIPE_SECRET_KEY=${letters}`],
    ["a password in a file", `"password": "${letters}"`],
    ["a password in an address", `postgres://shop:${letters}@localhost/shop`],
    ["a private key", `-----BEGIN PRIVATE KEY-----\n${letters}\n-----END PRIVATE KEY-----`],
  ])("holds no %s", (_what, text) => {
    const clean = withoutSecrets(text);
    expect(clean).not.toContain(letters);
    expect(clean).toContain("[hidden]");
  });

  it("leaves ordinary words about tokens alone", () => {
    const text = "Tokens used: 1200. The password field is empty.";
    expect(withoutSecrets(text)).toBe(text);
  });
});

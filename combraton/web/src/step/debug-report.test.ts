import { describe, expect, it } from "@effect/vitest";

import { debugReport, type ReportFacts } from "./debug-report.ts";
import { withoutSecrets } from "./secrets.ts";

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

  // Every row is something a review found getting through. The values are made up and put together
  // here. Each row names the text, and the pieces of it that the report must not hold.
  const value = "Zq7Vn2Kd";
  const long = `${value}${letters}${letters}`;
  const address = (...parts: string[]) => parts.join("@");
  it.each([
    ["an API key", ["key sk", "ant", letters].join("-"), [letters]],
    ["a GitHub token", ["using ghp", letters].join("_"), [letters]],
    ["a bearer header", `Authorization: Bearer ${long}`, [value]],
    ["a named secret", `STRIPE_SECRET_KEY=${value}`, [value]],
    ["a password in a file", `"password": "${value}"`, [value]],
    ["a variable with KEY", `OPENAI_KEY=${value}`, [value]],
    ["another one", `STRIPE_KEY=${value}`, [value]],
    ["and another", `ENCRYPTION_KEY=${value}`, [value]],
    ["a variable with PASS", `DB_PASS=${value}`, [value]],
    ["a variable with AUTH", `NPM_AUTH=${value}`, [value]],
    ["a registry line", `//registry.npmjs.org/:_authToken=${value}`, [value]],
    [
      "a password of many words",
      `PASSWORD="correct horse battery"`,
      ["correct", "horse", "battery"],
    ],
    ["a password in escaped quotes", `{\\"password\\":\\"${value} more\\"}`, [value, "more"]],
    ["a password that holds a quote", `password="${value}\\"more words"`, [value, "more", "words"]],
    ["a password option", `mysql --password ${value} shop`, [value]],
    ["a token option", `deploy --token '${value} two'`, [value, "two"]],
    ["a user for curl", `curl -u deploy:${value} https://example.invalid`, [value]],
    ["a token header", `Authorization: token ${value}`, [value]],
    ["a cookie", `Cookie: session=${value}; other=${value}x`, [value]],
    [
      "a token in an address",
      `git clone https://${address(value, "github.com")}/shop.git`,
      [value],
    ],
    ["a key in a query", `GET https://example.invalid/list?key=${value}&page=2`, [value]],
    ["a signature in a query", `/file?X-Amz-Signature=${value}`, [value]],
    ["a bot address", `https://api.telegram.org/bot123456789:${long}/sendMessage`, [value]],
    [
      "a database password",
      `postgres://shop:${address("pa/ss", value)}@localhost/shop`,
      ["pa/ss", value],
    ],
    ["a Hugging Face key", `hf_${long}`, [value]],
    ["a SendGrid key", `SG.${long}.${long}`, [value]],
    ["a Google sign-in", `ya29.${long}`, [value]],
    ["a Slack app key", `xapp-1-${long}`, [value]],
    ["a webhook secret", `whsec_${long}`, [value]],
    ["an Amazon session key", "ASIA".concat("ABCDEFGHIJKLMNOP"), ["ABCDEFGHIJKLMNOP"]],
    [
      "a mail address",
      address("written by jane.roe", "example.invalid"),
      ["jane.roe", "example.invalid"],
    ],
    ["a disk's name", `${path("Volumes", "Jane Roe SSD", "shop")} is full`, ["Jane", "Roe"]],
    ["a folder name in one word", "cwd: -Users-jroe-shop", ["jroe"]],
    ["a private key", `-----BEGIN PRIVATE KEY-----\n${value}\n-----END PRIVATE KEY-----`, [value]],
    ["the end of a private key", `${value}\n-----END RSA PRIVATE KEY-----\ndone`, [value]],
  ])("holds no %s", (_what, text, gone) => {
    const clean = withoutSecrets(text);
    for (const piece of gone) expect(clean).not.toContain(piece);
    expect(clean).toMatch(/\[hidden\]|~/);
  });

  it.each([
    ["a home name with a space", path("Users", "Jane Roe", "shop"), "~/shop"],
    ["the same on Windows", "C:\\Users\\Jane Roe\\shop", "~\\shop"],
    ["doubled backslashes", "C:\\\\Users\\\\jroe\\\\shop", "~\\\\shop"],
    ["small letters", "c:\\users\\jroe\\shop", "~\\shop"],
  ])("says nothing of %s", (_what, text, left) => {
    expect(withoutSecrets(text)).toBe(left);
  });

  it("says nothing of the person in a project folder or a message that holds their name", () => {
    const text = `jroes-shop belongs to JRoe, see ${path("home", "jroe", "jroes-shop")}`;
    expect(withoutSecrets(text).toLowerCase()).not.toContain("jroe");
    expect(withoutSecrets("open jroes-shop", path("Users", "jroe")).toLowerCase()).not.toContain(
      "jroe",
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

  it.each([
    "Tokens used: 1200. The password field is empty.",
    "Tests  1 failed, 37 passed (38)",
    "npm error While resolving: react@19.2.0",
    "git push -u origin main",
    "Is it done? See src/send.ts:88",
  ])("leaves ordinary words alone: %s", (text) => {
    expect(withoutSecrets(text)).toBe(text);
  });
});

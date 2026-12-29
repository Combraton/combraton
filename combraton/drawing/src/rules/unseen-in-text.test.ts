import { describe, expect, it } from "vite-plus/test";

import { changeStep, command, fixture, question, reader } from "../../test/fixtures.ts";
import { checkWorkflow, problemsWithValues } from "../check.ts";
import { fixProblem } from "../fix.ts";
import { cleanAnswers } from "../unseen.ts";
import type { Workflow } from "../workflow.ts";

const good = fixture("sonnet-twoparts");
const withBrief = (brief: string) => changeStep(good, "build", { brief });
const withCommand = (text: string) => changeStep(good, "tests", { command: text });
const rule18 = (workflow: Workflow) =>
  checkWorkflow(workflow, "person").problems.filter(({ rule }) => rule === 18);

const england = "🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";

describe("a text that is no command", () => {
  it.each([
    ["a line from a chat", "\u200e[24/12/26, 10:00] Anna: it fails"],
    ["words from a web page", "Hello\u200b world, Donau\u00addampf, a\ufeffb, a\u2060b"],
    ["the start of a file", "\ufeffMend the login."],
    ["Arabic with a direction mark", "شغّل\u200f (test) \u061cنعم"],
    ["Hebrew with a direction mark", "הרץ \u200enpm test"],
    ["Thai with a place to break", "ทดสอบ\u200bระบบ"],
    ["Persian after Latin letters", "فایل PDF\u200cها را بخوان"],
    ["Persian after a number", "10\u200cها"],
    ["Mongolian", "ᠠ\u180bᠨ\u180d"],
    ["a Japanese name", "葛\u{e0100}城"],
    ["a picture as a sign", "☎\ufe0e call"],
    ["the flag of England", england],
    ["the flag of Scotland", "🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}"],
    ["the flag of Wales", "🏴\u{e0067}\u{e0062}\u{e0077}\u{e006c}\u{e0073}\u{e007f}"],
  ])("may have signs that hide nothing: %s", (_, text) => {
    expect(rule18(withBrief(text))).toEqual([]);
  });

  it.each([
    ["two marks in a row", "a\u200b\u200bb", "U+200B"],
    ["two different marks in a row", "a\u200e\u2060b", "U+200E"],
    ["a turned piece", "a\u202eb", "U+202E"],
    ["a turned piece that ends", "a\u2067b\u2069", "U+2067"],
    ["a tag letter", "a\u{e0041}b", "U+E0041"],
    ["words in tag letters after a flag", `${england}\u{e0041}`, "U+E0041"],
    ["other words in a flag", "🏴\u{e0072}\u{e006d}\u{e007f}", "U+E0072"],
    ["a private sign", "a\ue000b", "U+E000"],
    ["a control sign", "a\u0008b", "U+0008"],
    ["a joiner between Latin letters", "a\u200cb", "U+200C"],
    ["two joiners in a row", "ک\u200c\u200dک", "U+200C"],
    ["a variation of a Latin letter", "a\u{e0100}b", "U+E0100"],
    ["two variations of one letter", "葛\u{e0100}\u{e0101}", "U+E0101"],
    ["text style after a letter", "a\ufe0eb", "U+FE0E"],
    ["a filler that is drawn empty", "a\u{16fe4}b", "U+16FE4"],
    ["a number without a sign", "a\u0378b", "U+0378"],
    ["a number that is never a sign", "a\ufffeb", "U+FFFE"],
  ])("may not hide something: %s", (_, text, sign) => {
    expect(rule18(withBrief(text))).toMatchObject([
      {
        stepId: "build",
        text: expect.stringContaining(`in what it is told that nobody can see: ${sign} `),
      },
    ]);
  });
});

describe("a command stays strict", () => {
  it.each(["\u200b", "\u200e", "\u200f", "\u061c", "\ufeff", "\u00ad", "\u2060"])(
    "with one mark alone",
    (mark) => {
      expect(rule18(withCommand(`npm${mark} test`))).toHaveLength(1);
    },
  );

  it.each([
    ["a joiner after Latin letters", "cat PDF\u200cها"],
    ["a Mongolian variation", "cat ᠠ\u180b"],
    ["a Japanese variation", "cat 葛\u{e0100}"],
    ["a picture as a sign", "echo ☎\ufe0e"],
    ["a flag of tag letters", `echo ${england}`],
    ["a filler that is drawn empty", "echo \u{16fe4}"],
    ["a number without a sign", "echo \u0378"],
  ])("with %s", (_, text) => {
    expect(rule18(withCommand(text))).toHaveLength(1);
  });
});

describe("Fix deletes what nobody can see", () => {
  const mended = (workflow: Workflow) => {
    const [problem] = rule18(workflow);
    return problem === undefined ? undefined : fixProblem(workflow, problem);
  };

  it.each([
    ["a brief", withBrief("Mend\u202e it.\u{e0041}"), withBrief("Mend it.")],
    ["a brief with a mark", withBrief("Mend\u202e it.\u200b"), withBrief("Mend it.\u200b")],
    ["a command", withCommand("npm\u200b test"), withCommand("npm test")],
    ["odd spaces of a command", withCommand("npm\u00a0test"), withCommand("npm test")],
    [
      "odd lines of a command",
      withCommand("npm ci\u2028npm test"),
      withCommand("npm ci\nnpm test"),
    ],
    ["Windows lines", withCommand("npm ci\r\nnpm test"), withCommand("npm ci\nnpm test")],
    ["the summary", { ...good, summary: "It\u202e works." }, { ...good, summary: "It works." }],
  ])("in %s", (_, workflow, expected) => {
    expect(mended(workflow)).toEqual(expected);
  });

  it("in a question, its answers and a blank", () => {
    const answers = [
      { say: "Yes\u202e", then: "continue" as const },
      { say: "No", then: "end" as const },
    ];
    const asks = {
      ...good,
      blanks: [{ id: "a", ask: "What\u202e?", example: "e\u202e" }],
      steps: [
        { ...reader("read"), brief: "{{a}}", gives: "a\u202e" },
        { ...question("keep", ["read"]), question: "Keep it\u202e?", answers },
      ],
      loops: [],
    };
    let now: Workflow = asks;
    for (let left = 5; left > 0; left -= 1) {
      expect(rule18(now)).toHaveLength(left);
      now = mended(now) ?? now;
    }
    expect(JSON.stringify(now)).toBe(JSON.stringify(asks).replaceAll("\u202e", ""));
  });

  it("but not when a command then publishes without asking", () => {
    expect(mended(withCommand("npm pub\u200blish"))).toBeNull();
  });
});

describe("an answer of the person", () => {
  const asks: Workflow = {
    ...good,
    blanks: [
      { id: "wrong", ask: "What goes wrong?", example: "The login fails." },
      { id: "test", ask: "Which command?", example: "npm test" },
    ],
    steps: [
      { ...reader("read"), brief: "Mend this: {{wrong}}" },
      command("tests", "{{test}}", ["read"]),
    ],
    loops: [],
  };
  const hidden = (wrong: string, test: string) =>
    problemsWithValues(asks, { wrong, test }).filter(({ rule }) => rule === 18);
  const says = (stepId: string, text: string) => ({ rule: 18, level: "mustFix", stepId, text });

  it("is named by its question", () => {
    expect(hidden("It\u202e fails", "npm\u00a0test")).toEqual([
      says(
        "read",
        "Your answer to “What goes wrong?” has a sign that nobody can see: U+202E after “It”. Delete it there.",
      ),
      says(
        "tests",
        "Your answer to “Which command?” has a sign that nobody can see: U+00A0 after “npm”. Type an ordinary space there instead.",
      ),
    ]);
  });

  it("is not blamed for what the drawing itself hides", () => {
    const own = changeStep(asks, "read", { brief: "Mend\u202e this: {{wrong}}" });
    const found = problemsWithValues(own, { wrong: "It fails", test: "npm test" });
    expect(found.map(({ text }) => text)).toEqual([
      expect.stringContaining(
        "has a sign in what it is told that nobody can see: U+202E after “Mend”",
      ),
    ]);
  });

  it("loses its marks when it is saved, and nothing else", () => {
    expect(
      cleanAnswers({
        wrong: "\u200e[24/12/26, 10:00] Anna:\u00a0it\u200b\u200b fails ⚠️ 👩‍💻\u202e",
        test: "\ufeffnpm\u2060 te\u00adst\u200f\u061c",
      }),
    ).toEqual({ wrong: "[24/12/26, 10:00] Anna:\u00a0it fails ⚠️ 👩‍💻\u202e", test: "npm test" });
  });
});

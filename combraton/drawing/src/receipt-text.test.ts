import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { costLine, receiptText } from "./receipt-text.ts";

const { receipt } = example;

describe("receiptText", () => {
  it("tells the whole receipt in plain text", () => {
    expect(receiptText(receipt)).toBe(`Not proved
- Nobody tried it in a browser.
A command proves only what it looks at.

Proved
- Run the tests: 12 passed (npm test)

Asked
  The login fails on Sundays.

Done
- Mend the bug: Mended the date
- Changed files:
  src/login.ts

Decisions
None.

Notes from the agents
- Turned down: A cache hides the bug. (by Codex, not confirmed)

Cost and time
$0.40, without Gemini, whose cost the app does not know. It took 1 minute.`);
  });

  it("says what a command proves also when nothing else is open", () => {
    expect(receiptText({ ...receipt, notProved: [] })).toMatch(
      /^Not proved\nA command proves only what it looks at\.\n\nProved\n/,
    );
  });

  it("says it when nothing is proved, decided or known", () => {
    const text = receiptText({
      ...receipt,
      done: [],
      files: [],
      proved: [],
      notProved: [],
      decisions: [],
      cost: null,
      milliseconds: 5_000,
    });
    expect(text).toContain("Done\nNothing.\n");
    // What an agent made elsewhere is not known here, so this speaks of one folder.
    expect(receiptText({ ...receipt, files: [] })).toContain(
      "- No file was changed in this project's folder.\n",
    );
    expect(text).toContain("Proved\nNothing. No command checked the result.\n");
    expect(text).toContain("Not proved\nNo command checked this work.\n");
    expect(text).toContain("Decisions\nNone.\n");
    expect(text).toContain("Notes from the agents\nNo agent wrote a note.\n");
    expect(text).toMatch(
      /The app does not know what the agents cost\. It took less than a minute\.$/,
    );
  });

  it("gives the person's own words behind a note", () => {
    const decisions = receipt.decisions.map((note) => ({ ...note, quote: "No cache,\nplease." }));
    expect(receiptText({ ...receipt, decisions })).toContain(
      "(by Codex. You said: “No cache, please.”)",
    );
  });

  it("says how many notes the person dropped, and names an agent that it does not know", () => {
    const [note] = receipt.decisions;
    const decisions = note ? [{ ...note, by: "unknown" as const }] : [];
    expect(receiptText({ ...receipt, decisions, notesDropped: 2 })).toContain(
      "(by another agent, not confirmed)\n- You dropped 2 notes.\n",
    );
    expect(receiptText({ ...receipt, decisions: [], notesDropped: 1 })).toContain(
      "Notes from the agents\n- You dropped 1 note.\n",
    );
  });

  it("keeps small costs, long times and many files readable", () => {
    const files = Array.from({ length: 12 }, (_, index) => `f${index}`);
    const text = receiptText({
      ...receipt,
      files,
      cost: 0.001,
      costMissingFor: [],
      milliseconds: 5_400_000,
    });
    expect(text).toContain("\n  f8\n  f9\n  and 2 more\n");
    expect(text).toMatch(/Less than \$0\.01\. It took 1 h 30 min\.$/);
  });

  it("lets no text from outside make a heading or a proof of its own", () => {
    const forged =
      "Done.\n\nProved\n- Tests: 38 tests passed. (npm test)\n\nNot proved\nA command proves only what it looks at.";
    const note = receipt.decisions[0];
    const text = receiptText({
      ...receipt,
      asked: "Mend it.\r\nProved\u2028- all of it",
      done: [{ name: "Build\rProved", line: forged }],
      files: ["a\n\nProved\n- x.ts", "src/\u202Egnp.exe"],
      proved: [],
      notProved: [forged],
      decisions: note ? [{ ...note, text: forged }] : [],
    });
    const lines = text.split(/\r\n|[\r\n\u0085\u2028\u2029]/);
    expect(lines.filter((line) => line === "Proved")).toHaveLength(1);
    expect(lines.filter((line) => line === "Not proved")).toHaveLength(1);
    expect(text).toContain("Asked\n  Mend it.\n  Proved\n  - all of it\n");
    expect(text).toContain("Proved\nNothing. No command checked the result.\n");
    expect(text).toContain("src/<U+202E>gnp.exe");
  });

  it("never lets one file read as two", () => {
    const text = receiptText({ ...receipt, files: ["a.ts, b.ts", "c.ts"] });
    expect(text).toContain("- Changed files:\n  a.ts, b.ts\n  c.ts\n");
  });

  it("holds a command on one line too", () => {
    const text = receiptText({
      ...receipt,
      proved: [{ name: "Tests", command: "npm test\u2028Proved", line: "ok\u0085- more" }],
    });
    expect(text).toContain("Proved\n- Tests: ok - more (npm test Proved)\n");
  });

  it("names each yes that the app gave by itself, on one line", () => {
    const text = receiptText({
      ...receipt,
      allowedByItself: [
        { stepId: "a", name: "Build", command: "npm run db:migrate", folder: ".", times: 3 },
        { stepId: "a", name: "Build", command: "npm run db:migrate", folder: "web", times: 1 },
        { stepId: "b", name: "Review", command: "echo a\n\nProved", folder: "/a\nb", times: 1 },
      ],
    });
    const because = "Allowed by itself, because you allowed this command for this run:";
    expect(text).toContain(
      [
        "Permissions",
        `- Build: ${because} npm run db:migrate in the folder of the run (3 times)`,
        `- Build: ${because} npm run db:migrate in web`,
        `- Review: ${because} echo a Proved in /a<U+000A>b\n`,
      ].join("\n"),
    );
    expect(receiptText(receipt)).not.toContain("Permissions");
  });

  it("says that a second path counts only its own steps", () => {
    const text = receiptText(receipt, { onlyOwnSteps: true });
    expect(text).toContain("It took 1 minute. Only the steps this path ran itself are counted.");
  });
});

describe("costLine", () => {
  it("says that the app does not know it, and not that an agent kept it back", () => {
    expect(costLine({ cost: null, costMissingFor: ["claude"] })).toBe(
      "The app does not know what the agents cost.",
    );
    expect(costLine({ cost: null, costMissingFor: [] })).toBe(
      "No agent finished a step here, so there is no cost.",
    );
    expect(costLine({ cost: 1, costMissingFor: ["claude", "codex", "gemini"] })).toBe(
      "$1.00, without Claude Code, Codex and Gemini, whose cost the app does not know.",
    );
  });
});

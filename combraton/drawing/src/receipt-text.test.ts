import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { receiptText } from "./receipt-text.ts";

const { receipt } = example;

describe("receiptText", () => {
  it("tells the whole receipt in plain text", () => {
    expect(receiptText(receipt)).toBe(`Asked
The login fails on Sundays.

Done
- Mend the bug: Mended the date
- Changed files: src/login.ts

Proved
- Run the tests: 12 passed (npm test)

Not proved
- Nobody tried it in a browser.

Decisions
- Turned down: A cache hides the bug. (by Codex, not confirmed by you)

Cost
$0.40, without Gemini, which did not report it. It took 1 minute.`);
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
    expect(text).toContain("Proved\nNothing. No command checked the result.\n");
    expect(text).toContain("Not proved\nNothing that we know of.\n");
    expect(text).toContain("Decisions\nNone.\n");
    expect(text).toMatch(/No agent reported its cost\. It took less than a minute\.$/);
  });

  it("says how many notes the person dropped, and names an agent that it does not know", () => {
    const [note] = receipt.decisions;
    const decisions = note ? [{ ...note, by: "unknown" as const }] : [];
    expect(receiptText({ ...receipt, decisions, notesDropped: 2 })).toContain(
      "(by another agent, not confirmed by you)\n- You dropped 2 notes.\n",
    );
    expect(receiptText({ ...receipt, decisions: [], notesDropped: 1 })).toContain(
      "Decisions\n- You dropped 1 note.\n",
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
    expect(text).toContain("f8, f9 and 2 more\n");
    expect(text).toMatch(/Less than \$0\.01\. It took 1 h 30 min\.$/);
  });
});

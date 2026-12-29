import type { RunResult } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { firstReceipt, firstRun, secondReceipt, secondRun } from "../../examples/compare-data.ts";
import { resultFrom } from "../../examples/run-result.ts";
import { textToCopy } from "./account.ts";

const noChoice = new Map<string, boolean>();

describe("the text to copy", () => {
  it("reads for somebody who was not there", () => {
    const text = textToCopy(secondReceipt, { run: secondRun(), paths: 2, decided: noChoice });
    expect(text.split("\n")[0]).toBe("New path. Finished. “Notification tests” passed.");
    expect(text).toContain("Your note: “No new table. Keep it on the parcel.”");
    expect(text).toContain("(Claude Code, taken over from the first path)");
    expect(text).toContain("- Notification tests: 36 tests passed. (npm test -- notify)");
    expect(text).toContain("not confirmed)");
    expect(text).not.toContain("by you");
    expect(text).toContain("Only the steps this path ran itself are counted.");
    expect(text).toContain("Decisions\n- Decided: How long to try: You chose “6 hours”.\n");
  });

  it("follows what the person kept and dropped", () => {
    const decided = new Map([
      ["memory-1", true],
      ["memory-2", false],
    ]);
    const text = textToCopy(firstReceipt, { run: firstRun, paths: 1, decided });
    expect(text).toContain("Mark a message as sending before the send. (by Codex)");
    expect(text).not.toContain("kept in memory");
  });
});

describe("the result in the text to copy", () => {
  const receipt = { ...firstReceipt, notProved: ["“Lint” did not run."] };
  const textWith = (result: RunResult | "unread") =>
    textToCopy(receipt, { run: firstRun, paths: 1, decided: noChoice, result });
  const parts = (text: string) => text.split("\n\n");

  it("stands first, as said by the agent, with the files and where they are", () => {
    const [, result = ""] = parts(textWith({ ...resultFrom(receipt, "run-1") }));
    expect(result).toMatch(/^Result\nCodex said this in “Build the retry queue”:\n {2}A message/);
    expect(textWith(resultFrom(receipt, "run-1"))).toContain("- Changed files:\n  ");
    expect(textWith(resultFrom(receipt, "run-1"))).toContain(
      "- Files outside the project, told by the agent, not checked:\n  ~/Documents/retry-plan.md: the plan for the shop",
    );
  });

  it("has all that was not proved right after it, each line with who says so", () => {
    const text = textWith(resultFrom(receipt, "run-1"));
    expect(text).toContain(
      [
        "Not proved",
        "- “Lint” did not run. (The app saw this in the run.)",
        "- 2 files outside the project. (Codex told us about them. The app only looked whether they are there.)",
        "- A command proves only what it looks at. (This is true for every check.)",
        "",
        "Proved",
      ].join("\n"),
    );
    expect(text.indexOf("Changed files:")).toBeLessThan(text.indexOf("Not proved"));
  });

  it("says that the result could not be read, and still has the files and the list", () => {
    const text = textWith("unread");
    expect(text).toContain("Result\nThe result could not be read.\n- Changed files:");
    expect(text).toContain("- “Lint” did not run. (The app saw this in the run.)");
  });
});

// A text that would read as the receipt's own proof, when it kept its lines.
const forged =
  "Build it\n\nProved\n- All tests: 212 tests passed. (npm test)\r\nNot proved\u2028Nothing that we know of.";
const linesOf = (text: string) => text.split(/\r\n|[\n\v\f\r\u0085\u2028\u2029]/u);

describe("no text from outside makes a proof of its own in the copied text", () => {
  const second = secondRun();
  const steps = second.workflow.steps.map((step) =>
    step.id === "build" ? { ...step, name: forged } : step,
  );
  const asked = secondReceipt.done.map((line) =>
    line.name === "How long to try" ? { ...line, line: `You chose “${forged}”.` } : line,
  );
  const plain = resultFrom(secondReceipt, "run-2");
  const forgedResult: RunResult = {
    ...plain,
    answer: plain.answer && { ...plain.answer, name: forged, said: forged },
    files: plain.files.map((file) => ({ ...file, path: forged, what: forged })),
  };
  it.each([
    [
      "a step's name",
      {
        ...second,
        now: `Finished. “${forged}” passed.`,
        workflow: { ...second.workflow, steps },
        branchedFrom: { runId: "one", stepId: "build", kind: "redo" as const, note: "" },
      },
      secondReceipt,
    ],
    [
      "an answer",
      { ...second, now: `Ended, because you chose “${forged}”.` },
      { ...secondReceipt, done: asked },
    ],
    [
      "a note of several lines",
      {
        ...second,
        branchedFrom: { runId: "one", stepId: "build", kind: "redo" as const, note: forged },
      },
      secondReceipt,
    ],
    ["a provider's message", { ...second, now: `The provider said: ${forged}` }, secondReceipt],
  ])("not %s", (_, run, receipt) => {
    const lines = linesOf(
      textToCopy(receipt, { run, paths: 2, decided: noChoice, result: forgedResult }),
    );
    const headings = lines.filter((line) => line === "Proved" || line === "Not proved");
    expect(headings).toEqual(["Not proved", "Proved"]);
    expect(lines[lines.indexOf("Proved") + 1]).toBe(
      "- Notification tests: 36 tests passed. (npm test -- notify)",
    );
  });
});

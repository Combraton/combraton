import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { changesTold, firstSentence } from "./changes-told.ts";

const runOf = (name: string, path = 0): RunView => {
  const run = works.get(name)?.runs[path];
  if (!run) throw new Error(`There is no example "${name}" with a run.`);
  return run;
};

describe("the first sentence of a result", () => {
  it.each([
    ["Wrote the rules. One key per parcel.", "Wrote the rules", "One key per parcel."],
    ["38 tests passed.", "38 tests passed", ""],
    ["Changed send.ts in v1.2 of it. Done!", "Changed send.ts in v1.2 of it", "Done!"],
    ["Is it safe? Yes, it is.", "Is it safe?", "Yes, it is."],
    ["No full stop\n  and two lines", "No full stop and two lines", ""],
    ["It goes on... Then it ends.", "It goes on...", "Then it ends."],
    ['Says "Done." Nothing else.', 'Says "Done."', "Nothing else."],
    ["1. Read the files. 2. Fixed them.", "1. Read the files", "2. Fixed them."],
    [
      "Compared Node vs. Bun and chose Node. It is there.",
      "Compared Node vs. Bun and chose Node",
      "It is there.",
    ],
    ["Uses a queue, e.g. Redis. It is new.", "Uses a queue, e.g. Redis", "It is new."],
    ["Moved to v1.2. It works.", "Moved to v1.2", "It works."],
    ["Changed send.ts. Added a test.", "Changed send.ts", "Added a test."],
    ["Asked Dr. Rao about it. She agrees.", "Asked Dr. Rao about it", "She agrees."],
  ])("of %j", (text, head, rest) => {
    expect(firstSentence(text)).toEqual([head, rest]);
  });
});

describe("what changed", () => {
  it("is what each step told, newest first, with the person's own answer and what was asked", () => {
    const told = changesTold(runOf("two-paths"), {}, null);
    expect(told.map(({ stepId }) => stepId)).toEqual([
      "tests",
      "review",
      "build",
      "window",
      "plan",
      "errors",
      "read",
    ]);
    expect(told[3]).toEqual({
      key: "window",
      opens: "chat",
      stepId: "window",
      head: "You chose 6 hours",
      rest: "How long should we keep trying to send a pickup message?",
      name: "How long to try",
    });
  });

  it("leaves out what a second path took over, and what has not ended", () => {
    const second = changesTold(runOf("two-paths", 1), {}, null);
    expect(second.map(({ stepId }) => stepId)).toEqual(["tests", "review", "build"]);
    expect(changesTold(runOf("still-running", 1), {}, null)).toEqual([]);
  });

  it("holds a failure too", () => {
    const [last] = changesTold(runOf("paths-failed", 1), {}, null);
    expect(last?.head).toBe("2 of 36 tests failed: a message was sent twice after a restart");
  });
});

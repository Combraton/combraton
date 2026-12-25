import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { commandsOf, nextEnd, type Seen, unreadOf, withSight } from "./read-commands.ts";

const check = (id: string, command: string) => ({
  id,
  kind: "check" as const,
  name: id,
  command,
  after: [],
});
const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Two checks",
  summary: "",
  useWhen: "",
  blanks: [{ id: "proof", ask: "Which command proves it?", example: "npm test" }],
  steps: [check("tests", "npm test"), check("proof", "{{proof}}"), check("empty", " ")],
  loops: [],
};
const none: Seen = new Map();
const [tests, proof] = commandsOf(workflow, { proof: "make check" });
const both = { first: true, last: true };

describe("the commands that Run starts", () => {
  it("have the answers in them, and an empty one is none", () => {
    expect(commandsOf(workflow, { proof: "make check" })).toEqual([
      { stepId: "tests", text: "npm test" },
      { stepId: "proof", text: "make check" },
    ]);
  });
});

describe("a command", () => {
  it("is read when its first and its last line were seen, also one after the other", () => {
    const begun = withSight(none, tests!, { first: true, last: false });
    expect(unreadOf([tests!, proof!], begun)).toEqual([tests, proof]);
    const ended = withSight(begun, tests!, { first: false, last: true });
    expect(unreadOf([tests!, proof!], ended)).toEqual([proof]);
  });

  it("stays read until its text is another one", () => {
    const seen = withSight(none, proof!, both);
    expect(withSight(seen, proof!, { first: false, last: false })).toBe(seen);
    const [, changed] = commandsOf(workflow, { proof: "rm -rf reports" });
    expect(unreadOf([proof!], seen)).toEqual([]);
    expect(unreadOf([changed!], seen)).toEqual([changed]);
  });

  it("is not read because another step has the same text", () => {
    const seen = withSight(none, tests!, both);
    const same = { ...tests!, stepId: "again" };
    expect(unreadOf([tests!, same], seen)).toEqual([same]);
  });

  it("is led to at its first line, and after that at its last", () => {
    expect(nextEnd(tests!, none)).toBe("first");
    expect(nextEnd(tests!, withSight(none, tests!, { first: false, last: true }))).toBe("first");
    expect(nextEnd(tests!, withSight(none, tests!, { first: true, last: false }))).toBe("last");
  });
});

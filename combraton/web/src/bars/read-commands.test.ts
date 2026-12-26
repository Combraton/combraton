import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import {
  commandsOf,
  type Line,
  nextSpot,
  type Seen,
  unreadOf,
  withSight,
} from "./read-commands.ts";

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
// The lines of a command, "x" for each one that is in sight and "." for each other one.
const lines = (sight: string, share = 1): readonly Line[] =>
  [...sight].map((one) => ({ share, start: one === "x", end: one === "x" }));

describe("the commands that Run starts", () => {
  it("have the answers in them, and an empty one is none", () => {
    expect(commandsOf(workflow, { proof: "make check" })).toEqual([
      { stepId: "tests", text: "npm test" },
      { stepId: "proof", text: "make check" },
    ]);
  });
});

describe("a command", () => {
  it("is read when every line was seen, also one after the other", () => {
    const begun = withSight(none, tests!, lines("xx..."));
    const jumped = withSight(begun, tests!, lines("....x"));
    expect(unreadOf([tests!, proof!], jumped)).toEqual([tests, proof]);
    const ended = withSight(jumped, tests!, lines(".xxx."));
    expect(unreadOf([tests!, proof!], ended)).toEqual([proof]);
  });

  it("stays read until its text is another one", () => {
    const seen = withSight(none, proof!, lines("x"));
    expect(withSight(seen, proof!, lines("..", 0.5))).toBe(seen);
    const [, changed] = commandsOf(workflow, { proof: "rm -rf reports" });
    expect(unreadOf([proof!], seen)).toEqual([]);
    expect(unreadOf([changed!], seen)).toEqual([changed]);
  });

  it("begins anew when its lines are broken otherwise before it is read", () => {
    const begun = withSight(none, tests!, lines("xx."));
    expect(withSight(begun, tests!, lines("..."))).toBe(begun);
    expect(unreadOf([tests!], withSight(begun, tests!, lines("..x")))).toEqual([]);
    expect(unreadOf([tests!], withSight(begun, tests!, lines("..x", 0.9)))).toEqual([tests]);
    expect(nextSpot(tests!, withSight(begun, tests!, lines("....")))).toMatchObject({ line: 0 });
  });

  it("is not read because another step has the same text", () => {
    const seen = withSight(none, tests!, lines("x"));
    const same = { ...tests!, stepId: "again" };
    expect(unreadOf([tests!, same], seen)).toEqual([same]);
  });

  it("goes on at the first line that was not seen", () => {
    expect(nextSpot(tests!, none)).toEqual({ line: 0, side: "start" });
    expect(nextSpot(tests!, withSight(none, tests!, lines("xx.x")))).toEqual({
      line: 2,
      side: "start",
    });
    const half = [{ share: 1, start: true, end: false }];
    expect(nextSpot(tests!, withSight(none, tests!, half))).toEqual({ line: 0, side: "end" });
  });
});

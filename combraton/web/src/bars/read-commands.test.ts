import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import {
  type Command,
  commandsOf,
  isBeingRead,
  type Line,
  lookAt,
  nextSpot,
  outOfSight,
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
/** One look at a page that shows this command alone. */
const look = (seen: Seen, command: Command, now: readonly Line[], at: number) =>
  withSight(seen, [[command, now]], at);
/** The command stood there like this for a second. */
const aSecond = (seen: Seen, command: Command, now: readonly Line[]) =>
  look(look(seen, command, now, 5000), command, now, 6000);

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
    const begun = aSecond(none, tests!, lines("xx..."));
    const jumped = aSecond(begun, tests!, lines("....x"));
    expect(unreadOf([tests!, proof!], jumped)).toEqual([tests, proof]);
    const ended = aSecond(jumped, tests!, lines(".xxx."));
    expect(unreadOf([tests!, proof!], ended)).toEqual([proof]);
    expect(isBeingRead(ended)).toBe(false);
  });

  it("stays read until its text is another one", () => {
    const seen = aSecond(none, proof!, lines("x"));
    expect(look(seen, proof!, lines("..", 0.5), 9000)).toBe(seen);
    const [, changed] = commandsOf(workflow, { proof: "rm -rf reports" });
    expect(unreadOf([proof!], seen)).toEqual([]);
    expect(unreadOf([changed!], seen)).toEqual([changed]);
  });

  it("begins anew when its lines are broken otherwise before it is read", () => {
    const begun = aSecond(none, tests!, lines("xx."));
    expect(look(begun, tests!, lines("..."), 9000)).toBe(begun);
    expect(unreadOf([tests!], aSecond(begun, tests!, lines("..x")))).toEqual([]);
    expect(unreadOf([tests!], aSecond(begun, tests!, lines("..x", 0.9)))).toEqual([tests]);
    expect(nextSpot(tests!, aSecond(begun, tests!, lines("....")))).toMatchObject({ line: 0 });
  });

  it("is not read because another step has the same text", () => {
    const seen = aSecond(none, tests!, lines("x"));
    const same = { ...tests!, stepId: "again" };
    expect(unreadOf([tests!, same], seen)).toEqual([same]);
  });

  it("goes on at the first line that was not seen", () => {
    expect(nextSpot(tests!, none)).toEqual({ line: 0, side: "start" });
    expect(nextSpot(tests!, aSecond(none, tests!, lines("xx.x")))).toEqual({
      line: 2,
      side: "start",
    });
    const half = [{ share: 1, start: true, end: false }];
    expect(nextSpot(tests!, aSecond(none, tests!, half))).toEqual({ line: 0, side: "end" });
  });
});

describe("the time that a command takes to be read", () => {
  const first = look(none, tests!, lines("x"), 5000);

  it("is a second in clear sight, and until then nobody has to be led there", () => {
    const soon = look(first, tests!, lines("x"), 5999);
    expect(soon).toBe(first);
    expect(unreadOf([tests!], soon)).toEqual([tests]);
    expect(outOfSight([tests!, proof!], soon)).toEqual([proof]);
    expect(isBeingRead(soon)).toBe(true);
    expect(unreadOf([tests!], look(soon, tests!, lines("x"), 6000))).toEqual([]);
  });

  it("begins anew after a moment out of sight, or off the page", () => {
    for (const away of [look(first, tests!, lines("."), 5500), withSight(first, [], 5500)]) {
      expect(outOfSight([tests!], away)).toEqual([tests]);
      const back = look(away, tests!, lines("x"), 5600);
      expect(unreadOf([tests!], look(back, tests!, lines("x"), 6500))).toEqual([tests]);
      expect(unreadOf([tests!], look(back, tests!, lines("x"), 6600))).toEqual([]);
    }
  });

  // The times of the looks at a page that shows the command from the first one on.
  const isReadAfter = (...looks: readonly number[]) => {
    let [clock, seen] = [{ time: 0, lookedAt: 0 }, none];
    for (const at of looks) {
      clock = lookAt(clock, at);
      seen = look(seen, tests!, lines("x"), clock.time);
    }
    return unreadOf([tests!], seen).length === 0;
  };

  it("has at most 300 ms from one look to the next, so a page that hangs reads nothing", () => {
    expect(isReadAfter(9000, 10_100)).toBe(false);
    expect(isReadAfter(9000, 60_000, 60_100)).toBe(false);
    // On a busy computer each look comes late, and it goes on all the same.
    expect(isReadAfter(9000, 9900, 10_800, 11_700)).toBe(false);
    expect(isReadAfter(9000, 9900, 10_800, 11_700, 12_600)).toBe(true);
    expect(isReadAfter(9000, 9100, 11_000, 11_300, 11_600)).toBe(true);
  });

  it("begins anew for another text, and for the first one when that comes back", () => {
    const [changed] = [{ ...tests!, text: "rm -rf reports" }];
    const other = look(first, changed, lines("x"), 5900);
    expect(unreadOf([changed], look(other, changed, lines("x"), 6100))).toEqual([changed]);
    const back = look(other, tests!, lines("x"), 6200);
    expect(unreadOf([tests!], look(back, tests!, lines("x"), 7100))).toEqual([tests]);
  });
});

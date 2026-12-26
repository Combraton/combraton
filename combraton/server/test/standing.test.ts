import type { CommandFiles, NumberedRunEvent } from "@combraton/runner";
import { expect, it } from "@effect/vitest";

import { standingOf } from "../src/standing.ts";

type Way = readonly [before: string, after: string, how?: "added" | "changed"];

const none = { paths: [], count: 0 };
const one = { paths: ["a.txt"], count: 1 };
const filesOf = ([before, after, how]: Way): CommandFiles => ({
  before,
  after,
  changed: how === "changed" ? one : none,
  added: how === "added" ? one : none,
});

/** The ends of commands, the first one with number 1. `null` is one whose files nobody could name. */
const endsOf = (ways: readonly (Way | null)[]): readonly NumberedRunEvent[] =>
  ways.map((way, at) => ({
    number: at + 1,
    at: "2026-12-24T09:00:00.000Z",
    event: {
      type: "checkEnded",
      stepId: `check ${at}`,
      round: 1,
      command: "true",
      exitCode: 0,
      output: "",
      ...(way === null ? {} : { files: filesOf(way) }),
    },
  }));

// The first command is the one that is asked about. The others came after it.
it.each<[string, readonly (Way | null)[], string | null, string]>([
  ["the files are the same", [["A", "A"]], "A", "counts"],
  ["nobody has looked since", [["A", "A"]], null, "counts"],
  ["somebody changed them", [["A", "A"]], "B", "older"],
  ["its files have no name", [null], "A", "unknown"],
  ["its files have no name, and nobody looked", [null], null, "unknown"],
  ["it changed files itself", [["A", "B", "changed"]], "B", "changedFiles"],
  ["it changed files, and they are back", [["A", "B", "changed"]], "A", "changedFiles"],
  ["it only added files", [["A", "B", "added"]], "B", "counts"],
  ["its new files are gone again", [["A", "B", "added"]], "A", "older"],
  [
    "a later one added files",
    [
      ["A", "A"],
      ["A", "B", "added"],
    ],
    "B",
    "counts",
  ],
  [
    "two later ones added files",
    [
      ["A", "B", "added"],
      ["B", "C", "added"],
      ["C", "D", "added"],
    ],
    "D",
    "counts",
  ],
  [
    "a later one changed files",
    [
      ["A", "A"],
      ["A", "B", "changed"],
    ],
    "B",
    "older",
  ],
  [
    "a later one changed files, and nobody looked",
    [
      ["A", "A"],
      ["A", "B", "changed"],
    ],
    null,
    "older",
  ],
  [
    "one added after one that changed",
    [
      ["A", "A"],
      ["A", "B", "changed"],
      ["B", "C", "added"],
    ],
    "C",
    "older",
  ],
  [
    "something changed between two commands",
    [
      ["A", "A"],
      ["B", "C", "added"],
    ],
    "C",
    "older",
  ],
  ["a later one is without names, and added files", [["A", "A"], null], "B", "older"],
  [
    "a later one is without names, and changed nothing",
    [["A", "A"], null, ["A", "B", "added"]],
    "B",
    "counts",
  ],
  [
    "the files went away and came back",
    [
      ["A", "A"],
      ["A", "B", "added"],
      ["A", "A"],
    ],
    "A",
    "counts",
  ],
])("%s", (_when, ways, now, standing) => {
  const [end, ...later] = endsOf(ways);
  if (end?.event.type !== "checkEnded") throw new Error("The first one is a command.");
  expect(standingOf(end.event.files, later, now)).toBe(standing);
});

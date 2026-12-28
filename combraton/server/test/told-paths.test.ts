// Told paths go out of a text quickly, whatever it holds: this runs again at each event of a run.
import { describe, expect, it } from "@effect/vitest";

import { pathsHidden } from "../src/told-paths.ts";
import { ended, numbered } from "./examples.ts";

const hiding = (paths: readonly string[]) => {
  const made = paths.map((path) => ({ path, what: "" }));
  const hide = pathsHidden(numbered([ended("build", { made })]));
  if (hide === null) throw new Error("There is nothing to hide.");
  return hide;
};

describe("a told path in a text", () => {
  it.each([
    ["~/a/plan.md", "In ~/a/plan.md.", "In plan.md."],
    ["~/a/plan.md", "In /Users/ana/a/plan.md, twice: ~/a/plan.md", "In plan.md, twice: plan.md"],
    ["/home/ana/a/plan.md", "(~/a/plan.md)", "(plan.md)"],
    ["~/a/plan.md", "In /root/a/plan.md", "In plan.md"],
    ["C:\\Users\\ana\\plan.md", "In D:\\Users\\ana\\plan.md", "In plan.md"],
    ["/data/out/", "In /data/out/list.csv", "In out/list.csv"],
    ["/data/plan", "In /data/planner and /data/plan-b", "In /data/planner and /data/plan-b"],
    ["~/plan.md", "The file a/plan.md of the project", "The file a/plan.md of the project"],
  ])("%s in: %s", (path, text, now) => {
    expect(hiding([path])(text)).toBe(now);
  });
});

describe("a text of 200,000 letters", () => {
  const length = 200_000;
  const twenty = Array.from({ length: 20 }, (_, index) => `~/deep/folder/plan-${index}.md`);
  const filled = (words: string) => words.repeat(Math.ceil(length / words.length)).slice(0, length);

  // oxlint-disable-next-line combraton/no-test-timeout-or-unreasoned-skip -- It waits for nothing: the limit is what this proves.
  it.each([
    ["only slashes", filled("/")],
    ["one path without a space", filled("/deep/folder")],
    ["a told path again and again", filled("/Users/ana/deep/folder/plan-7.md")],
    ["the end of a told path again and again", filled("/deep/folder/plan-7.md")],
    ["a home folder again and again", filled("~/deep/folder/plan-")],
  ])(
    "takes less than 100 ms with 20 told paths: %s",
    (_, text) => {
      expect(hiding(twenty)(text).length).toBeLessThanOrEqual(length);
    },
    100,
  );
});

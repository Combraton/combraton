// How much a step is told when several checks and reviews send its work back at once.
import type { Step } from "@combraton/drawing";
import { expect, it } from "vite-plus/test";

import { writeBrief } from "../src/brief.ts";
import { givenParts } from "../src/given.ts";
import { readHistory } from "../src/history.ts";
import { nothingToTell, type RunEvent } from "../src/index.ts";
import { agent, check, did, numbered, review, runOf } from "./drawings.ts";

const mend = agent("mend");
const back = (from: string, note: string): RunEvent => ({
  type: "sentBack",
  from,
  to: "mend",
  round: 2,
  note,
});
const failed = (command: string, output: string) => `The command "${command}" failed.\n\n${output}`;

/** What "mend" is told in its next round, and what the person sees of it in "Given". */
const toldAfter = (steps: readonly Step[], ...events: readonly RunEvent[]) => {
  const loops = steps.map(({ id }) => ({ from: id, backTo: "mend", max: 2 }));
  const input = runOf([mend, ...steps], loops);
  const history = readHistory(input, numbered([...did("mend"), ...events]));
  const about = { input, step: mend, history, memory: nothingToTell, personsFiles: [] };
  return {
    brief: writeBrief({ ...about, mark: "k3x9" }),
    given: givenParts(input, mend, history).flatMap((one) =>
      one.part === "sentBack" ? [one.text] : [],
    ),
  };
};

const tests = check("tests", ["mend"], "npm test");
const lint = check("lint", ["mend"], "npm run lint");
const types = check("types", ["mend"], "npm run types");
/** 20,000 letters, the most that is kept of an output. */
const long = (end: string) => `${"o".repeat(20_000 - end.length)}${end}`;
const lettersOf = (text: string, letter: string) => text.split(letter).length - 1;

it("one alone is told whole, by the letter, as it always was", () => {
  const { brief, given } = toldAfter([tests], back("tests", failed("npm test", long("1 failed"))));
  expect(brief).toContain(`It printed:\n<k3x9>\n${long("1 failed")}\n</k3x9>`);
  expect(given).toEqual([failed("npm test", long("1 failed"))]);
  const words = "Name the birds. ".repeat(2000).trim();
  const ofReview = toldAfter([review("look", ["mend"])], back("look", words));
  expect(ofReview.brief).toContain(words);
  expect(ofReview.given).toEqual([words]);
});

it("several stay whole as long as they are not too long together", () => {
  const outputs = [`${"o".repeat(9000)}1 failed`, `${"o".repeat(9000)}2 wrong`] as const;
  const { given } = toldAfter(
    [tests, lint],
    back("tests", failed("npm test", outputs[0])),
    back("lint", failed("npm run lint", outputs[1])),
  );
  expect(given).toEqual([failed("npm test", outputs[0]), failed("npm run lint", outputs[1])]);
});

it("three long ones share 20,000 evenly, each with its command, its end and the mark of the cut", () => {
  const { brief, given } = toldAfter(
    [tests, lint, types],
    back("tests", failed("npm test", long("1 failed"))),
    back("lint", failed("npm run lint", long("2 wrong"))),
    back("types", failed("npm run types", long("3 errors"))),
  );
  const cut = (end: string) => `[cut here]\n${long(end).slice(-6666)}`;
  expect(given).toEqual([
    failed("npm test", cut("1 failed")),
    failed("npm run lint", cut("2 wrong")),
    failed("npm run types", cut("3 errors")),
  ]);
  for (const end of ["1 failed", "2 wrong", "3 errors"]) {
    expect(brief).toContain(`It printed:\n<k3x9>\n${cut(end)}\n</k3x9>`);
  }
  for (const { command } of [tests, lint, types]) expect(brief).toContain(`\n\n${command}\n\n`);
});

it("what a short one leaves goes to the long one, and a review keeps its beginning", () => {
  const { given } = toldAfter(
    [tests, review("look", ["mend"])],
    back("tests", failed("npm test", "1 failed")),
    back("look", `Name the birds. ${"r".repeat(30_000)}`),
  );
  expect(given[0]).toBe(failed("npm test", "1 failed"));
  expect(given[1]).toMatch(/^Name the birds\. r+\n\[cut here\]$/);
  // 20,000 without the 8 letters of the output and the 16 before its own.
  expect(lettersOf(given[1]!.slice(16, -11), "r")).toBe(20_000 - 8 - 16);
});

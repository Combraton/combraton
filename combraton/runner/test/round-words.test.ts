// The sentences by which the web app finds where a new round begins in the chat of a step. It reads
// them in `apps/web/src/combraton/chatRounds.ts`, so who changes them here changes them there too.
import type { Loop } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { writeBrief } from "../src/brief.ts";
import { readHistory } from "../src/history.ts";
import { nothingToTell, type RunEvent } from "../src/index.ts";
import { agent, check, checked, did, numbered, review, runOf, unhappy } from "./drawings.ts";

const build = agent("build");
const steps = [build, review("look", ["build"]), check("tests", ["look"], "npm test")];
const loops: readonly Loop[] = [
  { from: "look", backTo: "build", max: 3 },
  { from: "tests", backTo: "build", max: 3 },
];

const briefAfter = (...events: readonly RunEvent[]) => {
  const input = runOf(steps, loops);
  const history = readHistory(input, numbered(events));
  const about = { input, step: build, history, memory: nothingToTell, personsFiles: [] };
  return writeBrief({ ...about, mark: "k3x9" });
};
const back = (from: string, note: string): RunEvent => ({
  type: "sentBack",
  from,
  to: "build",
  round: 2,
  note,
});

const begins = "You do one step of a larger piece of work.";
const cameBack = "\n\nYour work was sent back. The files are as you left them.\n\n";

describe("the brief of a later round", () => {
  it("says what the review found, on the line after the mark", () => {
    const text = briefAfter(
      ...did("build"),
      ...did("look", 1, unhappy),
      back("look", "The expiry message still sends."),
    );
    expect(text.startsWith(begins)).toBe(true);
    expect(text).toContain(`${cameBack}Put right what the text between the marks finds wrong.`);
    expect(text).toMatch(/\n\n<[^>\n]*k3x9>\nThe expiry message still sends\./);
  });

  it("says which command failed, in a paragraph of its own", () => {
    const text = briefAfter(
      ...did("build"),
      ...did("look"),
      ...checked("tests", 1),
      back("tests", "npm test failed"),
    );
    expect(text).toContain(`${cameBack}A command that has to prove this work fails on it.`);
    expect(text).toContain("The command:\n\nnpm test\n\n");
  });

  it("says nothing of it in the first round", () => {
    expect(briefAfter().startsWith(begins)).toBe(true);
    expect(briefAfter()).not.toContain("Your work was sent back.");
  });
});

import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { type CardModel, cardsOf, changesSentence, spokenLabel } from "./cards.ts";

const cards = (name: string): readonly CardModel[] => {
  const work = works.get(name);
  if (!work?.workflow) throw new Error(`There is no example "${name}" with a drawing.`);
  const { workflow, values, problems, runs } = work;
  return cardsOf({ workflow, run: runs.at(-1) ?? null, values, problems, plainChat: null });
};

const card = (name: string, stepId: string): CardModel => {
  const found = cards(name).find((one) => one.step.id === stepId);
  if (!found) throw new Error(`"${name}" has no step "${stepId}".`);
  return found;
};

const loudest = (name: string) =>
  cards(name)
    .filter((one) => one.loud !== null)
    .map((one) => [one.step.id, one.loud]);

describe("which card stands out", () => {
  it("is the one that needs the person, or else what failed, or else what works", () => {
    expect(loudest("permission")).toEqual([["build", "needsYou"]]);
    expect(loudest("second-round")).toEqual([["tests", "failed"]]);
    expect(loudest("running")).toEqual([
      ["read", "working"],
      ["errors", "working"],
    ]);
  });

  it("is the step a paused run stands at, and the step a draft has to mend", () => {
    expect(loudest("stopped")).toEqual([["build", "needsYou"]]);
    expect(loudest("failed")).toEqual([["tests", "failed"]]);
    expect(loudest("cannot-run")).toEqual([["build", "failed"]]);
  });

  it("is none when nothing waits, fails or works", () => {
    expect(loudest("draft")).toEqual([]);
    expect(loudest("done")).toEqual([]);
  });
});

describe("what a card says", () => {
  it("is green only for a command that passed, never for a review that approved", () => {
    const green = cards("done").filter((one) => one.state?.tone === "proved");
    expect(green.map((one) => [one.step.id, one.state?.word])).toEqual([["tests", "Passed"]]);
    expect(card("done", "review").state).toEqual({ word: "Finished", tone: "quiet" });
  });

  it("shows the command before there is a result, and where a question leads", () => {
    expect(card("draft", "tests")).toMatchObject({ command: "npm test -- notify", line: "" });
    expect(card("draft", "window")).toMatchObject({
      state: { word: "Stops for you" },
      leads: "6 hours or 24 hours goes on. Stop here ends the work.",
    });
  });

  it("says to a screen reader who does what, its state and what comes before", () => {
    expect(spokenLabel(card("running", "read"), [])).toBe(
      "Read how sending works. Claude Code. Working. Reading send.ts",
    );
    expect(spokenLabel(card("draft", "tests"), ["Review the change"])).toBe(
      "Notification tests. Command. Not started. Passes only if npm test -- notify does. After Review the change",
    );
  });

  it("announces only the cards whose state changed", () => {
    expect(changesSentence(cards("running"), cards("running"))).toBeNull();
    expect(changesSentence(cards("running"), cards("question"))).toContain(
      "How long to try: Needs you.",
    );
  });
});

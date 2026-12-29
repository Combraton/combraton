import type { Step } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { runAt, step as stepOfRun } from "../../examples/story.ts";
import {
  answersSentence,
  filled,
  firstParagraph,
  inTurnSentence,
  loopNow,
  loopWords,
} from "./words.ts";

const step = (id: string) => pickupWorkflow.steps.find((one) => one.id === id);

describe("the words of a loop", () => {
  const loop = { from: "review", backTo: "build", max: 2 };

  it("say before the run why it goes back and how often at most", () => {
    expect(loopWords(step("review"), loop)).toEqual({
      title: "Review loop",
      when: "if it finds problems",
      why: "Goes back if the review finds problems.",
      round: "at most 2 times",
      gone: false,
    });
  });

  it("say during the run which round it is", () => {
    const now = { from: "tests", backTo: "build", round: 2, rounds: 3 };
    expect(loopWords(step("tests"), { ...loop, from: "tests" }, now)).toEqual({
      title: "Check loop",
      when: "if it fails",
      why: "Goes back if the check fails.",
      round: "round 2 of 3",
      gone: true,
    });
  });
});

describe("the round of a loop", () => {
  const loop = { from: "review", backTo: "build", max: 2 };

  it("is counted once one of its two steps has started", () => {
    const before = runAt("Reading.", [stepOfRun("read", "working")]);
    const during = runAt("Building.", [stepOfRun("build", "working")]);
    expect(loopNow(before, loop)).toBeUndefined();
    expect(loopNow(during, loop)).toMatchObject({ round: 1, rounds: 3 });
    expect(loopNow(null, loop)).toBeUndefined();
  });
});

describe("the words of a card", () => {
  it("fill the blanks, and ask for what is still empty", () => {
    const blanks = [{ id: "what", ask: "What should be built?", example: "a switch" }];
    expect(filled("Build {{what}}.", { blanks }, { what: "a switch" })).toBe("Build a switch.");
    expect(filled("Build {{what}}.", { blanks }, {})).toBe("Build [What should be built?].");
  });

  it("fill blanks by the same rule as a run does", () => {
    const blanks = [{ id: "test-command", ask: "Which command proves it?", example: "npm test" }];
    const text = "{{test-command}} and {{ test-command }}";
    expect(filled(text, { blanks }, { "test-command": "npm test" })).toBe("npm test and npm test");
    expect(filled("Run {{ test-command }}.", { blanks }, { "test-command": "  " })).toBe(
      "Run [Which command proves it?].",
    );
  });

  it("take the first paragraph of a brief, its line breaks read as spaces", () => {
    expect(firstParagraph("Build this: a test that\nit is there\n\nRead the project first.")).toBe(
      "Build this: a test that it is there",
    );
    expect(firstParagraph("  Change send.ts only. Then stop.\n  \nMore.")).toBe(
      "Change send.ts only. Then stop.",
    );
  });

  it("say which answers go on and which end the work", () => {
    expect(
      answersSentence([
        { say: "Small", then: "continue" },
        { say: "Large", then: "continue" },
        { say: "Neither", then: "end" },
        { say: "Stop", then: "end" },
      ]),
    ).toBe("The work goes on with “Small” or “Large”. “Neither” or “Stop” ends the work.");
  });

  it("promise no end that gives up where no answer goes on", () => {
    expect(
      answersSentence([
        { say: "Keep it", then: "end" },
        { say: "Stop here", then: "end" },
      ]),
    ).toBe("The work goes to its end with “Keep it” or “Stop here”.");
  });
});

describe("why steps that change files wait for each other", () => {
  const change = (id: string, after: readonly string[]): Step => ({
    kind: "agent",
    id,
    name: id,
    agent: "claude",
    files: "changes",
    brief: "",
    gives: "",
    after,
  });
  const test = (after: readonly string[]): Step => {
    return { kind: "check", id: "test", name: "test", command: "npm test", after };
  };
  const said = (goal: string, ...steps: readonly Step[]) =>
    inTurnSentence({ ...pickupWorkflow, steps }, goal);
  const why =
    "Steps that change files work one after the other, so that none overwrites the work of another.";

  it("is said when one of them waits only for the other", () => {
    expect(said("Add a page and a guide", change("page", []), change("guide", ["page"]))).toBe(why);
  });

  it("is said when the goal wants them at the same time, also with a check between them", () => {
    const steps = [change("page", []), test(["page"]), change("guide", ["test"])];
    expect(said("Add a page and a guide", ...steps)).toBe(null);
    expect(said("Two agents work at the same time", ...steps)).toBe(why);
    expect(said("Do both in parallel.", ...steps)).toBe(why);
    expect(said("Do both concurrently.", ...steps)).toBe(why);
    expect(said("Show the prices side by side.", ...steps)).toBe(null);
  });

  it("is not said of a step that changes files beside one that only reads", () => {
    const read = { ...change("read", []), files: "reads" } as Step;
    expect(said("Do it in parallel", read, change("page", ["read"]))).toBe(null);
  });
});

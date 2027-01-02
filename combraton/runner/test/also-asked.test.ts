// What every agent is asked for besides its result: what it did not look at, and files outside.
import { describe, expect, it } from "vite-plus/test";

import { endOfAnswer } from "../src/answer.ts";
import { writeBrief } from "../src/brief.ts";
import { readHistory } from "../src/history.ts";
import { nothingToTell, type RunEvent, type StepEnd } from "../src/index.ts";
import { agent, did, numbered, review, runOf } from "./drawings.ts";

const input = runOf([agent("first"), agent("second", ["first"]), review("look", ["second"])]);

const briefOf = (stepId: string, events: readonly RunEvent[] = []) => {
  const step = input.workflow.steps.find(({ id }) => id === stepId);
  if (step === undefined || step.kind === "check" || step.kind === "question") throw new Error();
  const history = readHistory(input, numbered(events));
  return writeBrief({
    input,
    step,
    history,
    memory: nothingToTell,
    mark: "k3x9",
    personsFiles: [],
  });
};
const toSecond = (end: Partial<StepEnd>) => briefOf("second", did("first", 1, end));

const looked = { result: "Looked", notes: [] };
const approved = { ...looked, verdict: "approved", mustChange: "" };

describe("what an agent did not check", () => {
  it("is asked of everybody, and is no reason alone for a review to send work back", () => {
    for (const id of ["first", "look"]) {
      expect(briefOf(id)).toContain('"notChecked" is what you could not look at');
    }
    expect(briefOf("look")).toContain("is no reason alone to send work back");
    expect(briefOf("first")).not.toContain("verdict");
  });

  it("is told to the next agent before the long words of the last one", () => {
    const notChecked = ["I did not try it on Windows", "The queue was not reachable"];
    expect(toSecond({ notChecked, said: "bird ".repeat(5000) })).toContain(
      "Not checked: I did not try it on Windows\nNot checked: The queue was not reachable\nbird",
    );
    expect(toSecond({ notChecked: [] })).not.toContain("Not checked:");
  });

  it("is kept without empty and double lines", () => {
    const notChecked = [" The queue ", "", "The queue"];
    expect(endOfAnswer("agent", { ...looked, notChecked }, "").notChecked).toEqual(["The queue"]);
    expect(endOfAnswer("review", { ...approved, notChecked }, "")).toMatchObject({
      outcome: "done",
      verdict: "approved",
      notChecked: ["The queue"],
    });
  });

  // A step that was asked before an update hands back no list. An empty one says more than none.
  it("may be missing, and that is not the same as an empty list", () => {
    expect(endOfAnswer("agent", { ...looked, notChecked: [] }, "").notChecked).toEqual([]);
    for (const [kind, answer] of [
      ["agent", looked],
      ["review", approved],
    ] as const) {
      const end = endOfAnswer(kind, answer, "");
      expect(end.outcome).toBe("done");
      expect(end).not.toHaveProperty("notChecked");
    }
  });
});

describe("a file outside of the folder", () => {
  const plan = { path: "~/Desktop/plan.md", what: "the plan" };

  it("is asked of everybody, and made only when somebody asks for it", () => {
    for (const id of ["first", "look"]) {
      expect(briefOf(id)).toContain('"made" names each file that you made or changed outside');
      expect(briefOf(id)).toContain("only when you are asked for exactly that");
    }
    expect(briefOf("first")).not.toContain("only in this folder");
  });

  it("is kept with its whole path, and may be missing", () => {
    const made = [plan, { path: " /data/a.csv ", what: "" }, { path: " ", what: "nothing" }];
    expect(endOfAnswer("agent", { ...looked, made }, "").made).toEqual([
      plan,
      { path: "/data/a.csv", what: "" },
    ]);
    expect(endOfAnswer("agent", looked, "")).not.toHaveProperty("made");
  });

  it("is one of the first 100, and the end says how many more there were", () => {
    const made = Array.from({ length: 1000 }, (_, index) => ({ path: `/a/${index}`, what: "" }));
    const end = endOfAnswer("agent", { ...looked, made }, "");
    expect(end.made).toEqual(made.slice(0, 100));
    expect(end.madeLeftOut).toBe(900);
    expect(toSecond(end)).toContain(
      "/a/99\nOutside of this folder: 900 more files, not named here",
    );
    const all = endOfAnswer("agent", { ...looked, made: made.slice(0, 100) }, "");
    expect(all).not.toHaveProperty("madeLeftOut");
  });

  it("is told to the next agent, on one line each", () => {
    const made = [plan, { path: "/data/a.csv", what: "all\n# Orders" }];
    expect(toSecond({ made })).toContain(
      "Outside of this folder: ~/Desktop/plan.md (the plan)\nOutside of this folder: /data/a.csv (all # Orders)",
    );
  });
});

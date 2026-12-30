import { describe, expect, it } from "@effect/vitest";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { runAt, work } from "../../examples/story.ts";
import { fromStepLines, fromStepNotes, stepsThatCanRun } from "./from-step-words.ts";
import type { CanStart } from "./start-words.ts";

const noLoops = { ...pickupWorkflow, loops: [] };
const run = runAt("Finished.", [], { state: "done" });
const ids = pickupWorkflow.steps.map(({ id }) => id);
const from = (stepId: string, change: Partial<CanStart> = {}): CanStart => {
  const at = ids.indexOf(stepId);
  return {
    stepId,
    canStart: true,
    kept: ids.slice(0, at),
    again: ids.slice(at),
    filesFrom: "2026-12-24T10:20:00.000Z",
    ...change,
  };
};
const about = (place: CanStart, workflow = pickupWorkflow, of = work("a", { runs: [run] })) => ({
  work: of,
  workflow,
  place,
  source: "run 4",
});

describe("the steps that can run", () => {
  it("are also those that a loop sends the work back to, with all after them", () => {
    expect([...stepsThatCanRun(noLoops, ["tests"])]).toEqual(["tests"]);
    expect([...stepsThatCanRun(pickupWorkflow, ["tests"])].toSorted()).toEqual([
      "build",
      "review",
      "tests",
    ]);
  });

  it("follow a loop that is reached only through another one", () => {
    const loops = [
      { from: "tests", backTo: "build", max: 2 },
      { from: "review", backTo: "plan", max: 2 },
    ];
    expect(stepsThatCanRun({ ...pickupWorkflow, loops }, ["tests"]).has("plan")).toBe(true);
  });
});

describe("what happens", () => {
  it("says which steps are taken over, and what sends the work back to them", () => {
    expect(fromStepLines(about(from("tests")))).toEqual([
      "“Notification tests” runs",
      "6 steps are taken over from run 4, and do not run again unless “Review the change” or “Notification tests” sends the work back to “Build the retry queue”",
      "It works in its own new copy, with the files of run 4 from right before “Notification tests”",
      "Run 4 and its result stay in the list",
    ]);
  });

  it("says nothing of a way back where there is none", () => {
    const lines = fromStepLines(about(from("review"), noLoops));
    expect(lines[0]).toBe("“Review the change” and all after it run");
    expect(lines[1]).toBe("5 steps are taken over from run 4, and do not run again");
  });

  it("names a step beside it that has no result, and the chat that no run does", () => {
    const place = from("build", {
      kept: ["read", "plan", "window"],
      again: ["errors", "build", "review", "tests"],
    });
    const ofChat = work("a", {
      runs: [run],
      startedFromChat: { chatId: "a-chat", stepId: "read" },
    });
    const lines = fromStepLines(about(place, noLoops, ofChat));
    expect(lines).toContain("“Look at sending errors” runs too, because run 4 has no result of it");
    expect(lines).toContain("2 steps are taken over from run 4, and do not run again");
    expect(lines).toContain("Your chat, “Read how sending works”, is taken over too");
  });
});

describe("what to know before", () => {
  const notes = (place: CanStart, of = work("a", { runs: [run] }), when = "Today, 10:20") =>
    fromStepNotes(about(place, pickupWorkflow, of), { run, when });
  const titles = (told: ReturnType<typeof notes>) => told.map(({ title }) => title);

  it("is whose files it has, and that only one of the two can be merged", () => {
    expect(notes(from("tests"))).toEqual([
      {
        title: "The new run does not know what you changed in your folder since run 4 began.",
        text: "Its files are from today, 10:20.",
      },
      {
        title: "Only one of the two can go into your folder.",
        text: "Once run 4 or the new run is merged, the other one cannot be merged any more.",
      },
    ]);
  });

  it("gives no time where nobody knows it", () => {
    expect(notes(from("window"), undefined, "")[0]?.text).toBeUndefined();
  });

  it("is what the step will be told again, and what is new in the drawing", () => {
    const said = notes(from("build", { saidLater: ["Use one table.", "And keep it small."] }));
    expect(said.at(-1)).toEqual({
      title: "“Build the retry queue” is told again what you said to it later.",
      text: "“Use one table.” “And keep it small.”",
    });
    const changed = {
      ...run,
      workflow: {
        ...run.workflow,
        steps: run.workflow.steps.map((one) =>
          one.kind === "check" ? { ...one, command: "npm run old" } : one,
        ),
      },
    };
    const told = fromStepNotes(about(from("tests")), { run: changed, when: "" });
    expect(titles(told)).toContain("The drawing is not the same as in run 4.");
    expect(titles(notes(from("tests")))).not.toContain("The drawing is not the same as in run 4.");
  });
});

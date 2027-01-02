// What the box says about a press besides its steps, and what has to be read before it.
import type { PressOfProposal, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { pressFor, proposed } from "../../examples/proposals.ts";
import { runAt, work } from "../../examples/story.ts";
import { factsOf, toReadIn } from "./proposal-facts.ts";

const same = (more: Partial<PressOfProposal>) => pressFor(pickupWorkflow, pickupWorkflow, more);

const linesOf = (
  label: string,
  more: Partial<PressOfProposal>,
  of: WorkView = work("facts"),
  runId: string | null = null,
) => factsOf(same(more), of, { runId, way: "apply" }).find((one) => one.label === label)?.lines;

const withRun = (state: "running" | "paused") =>
  work("facts", { runs: [runAt("", [], { state })] });

describe("what comes after Apply", () => {
  it.each([
    ["draft", ["It starts nothing, and Undo takes it back."]],
    ["nextRun", ["It starts nothing. Press “Run it again” when you want a run with it."]],
    [
      "afterEnd",
      [
        "The run was over, and it goes on from there.",
        "These work then: “Build the retry queue” and “Notification tests”.",
      ],
    ],
    ["run", ["The run goes on with it.", "2 steps are still to come."]],
  ] as const)("is said for %s", (on, lines) => {
    expect(linesOf("After Apply", { on, toRun: ["build", "tests"] })).toEqual(lines);
  });

  it("leaves a paused run paused, and says so", () => {
    const lines = (state: "running" | "paused") =>
      linesOf("After Apply", { on: "run" }, withRun(state), "facts-run-1");
    expect(lines("running")).toEqual(["The run goes on with it."]);
    expect(lines("paused")).toEqual(["The run stays paused until you press Continue."]);
  });

  it("names the steps that a new loop can make work again", () => {
    expect(linesOf("Runs again", { on: "run" })).toEqual([
      "Nothing. No step that has begun is touched.",
    ]);
    expect(linesOf("Runs again", { on: "run", canRepeat: ["read", "errors"] })).toEqual([
      "“Read how sending works” and “Look at sending errors” have begun already. A new loop can make them work again.",
    ]);
    expect(linesOf("Runs again", { on: "draft" })).toBeUndefined();
  });
});

it("says which path it is for only where there are two", () => {
  const first = runAt("", []);
  const second = { ...first, runId: "run-2", path: "second" as const };
  const both = work("facts", { runs: [first, second] });
  expect(linesOf("For", { on: "run" }, both, "facts-run-2")).toEqual(["The new path"]);
  expect(linesOf("For", { on: "run" }, withRun("running"), "facts-run-1")).toBeUndefined();
});

it("asks to read every notice, command, instruction and change, each once and by a name of its own", () => {
  const [whole] = proposed;
  const can = whole!.proposal.can!;
  const all = toReadIn(can);
  const every = [
    ...can.notice.map(({ text }) => text),
    ...can.commands.map(({ command }) => command),
    ...can.instructions.map(({ text }) => text),
    ...can.changes,
  ];
  // One change stands among the notices too, and is shown and read there alone.
  expect(every).toHaveLength(all.length + 1);
  expect(all.map(({ text }) => text).toSorted()).toEqual([...new Set(every)].toSorted());
  expect(new Set(all.map(({ stepId }) => stepId)).size).toBe(all.length);
  // Nobody can read an empty text, and then nobody could ever apply it.
  const none = { stepId: "read", name: "", what: "brief", text: "", before: "Read." } as const;
  expect(toReadIn(same({ instructions: [none] })).map(({ stepId }) => stepId)).toEqual(
    same({}).changes.map((_, at) => `change ${at}`),
  );
});

it("asks to read what can work again, and that a run which was over goes on", () => {
  const more = { toRun: ["build"], canRepeat: ["read"] };
  const texts = (on: PressOfProposal["on"]) =>
    toReadIn(same({ on, ...more, changes: [] })).map(({ text }) => text);
  const again = "“Read how sending works” has begun already. A new loop can make it work again.";
  expect(texts("run")).toEqual([again]);
  expect(texts("afterEnd")).toEqual([
    again,
    "The run was over, and it goes on from there.",
    "These work then: “Build the retry queue”.",
  ]);
  // What is no surprise has no place among them.
  expect(toReadIn(same({ on: "run", toRun: ["build"], changes: [] }))).toEqual([]);
});

it("still asks for a command of a step that is not drawn, so that it never goes unseen", () => {
  const commands = [{ stepId: "gone", name: "", command: "rm notes", before: null }];
  expect(toReadIn(same({ commands }))).toContainEqual({ stepId: "command gone", text: "rm notes" });
});

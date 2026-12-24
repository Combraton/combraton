import { describe, expect, it } from "@effect/vitest";

import type { Drawing } from "./bring-together.ts";
import { whyNotRun } from "./checks.ts";
import type { Edit } from "./drawing-store.ts";
import {
  answered,
  briefed,
  briefOf,
  first,
  named,
  removed,
  server,
  state,
  summed,
  tick,
} from "./drawing-store-testkit.ts";
import { addStepAfter, changeStep, removeStep, setLoop } from "./step-edits.ts";

describe("an answer that is lost", () => {
  it("knows every text of mine that arrived, also when I have typed on", async () => {
    const there = server();
    const store = there.open();
    there.answerFirst();
    there.mode("savedButNoAnswer");
    store.change(named("H"), { key: "name" });
    await tick();
    there.mode("ok");
    store.change(named("He"), { key: "name" });
    await tick();
    store.change(named("Hel"), { key: "name" });
    await tick();
    there.deliver();
    await tick();
    expect(store.read().both).toEqual([]);
    expect(there.now().workflow.name).toBe("Hel");
    expect(state(store)).toBe("Saved.");
  });

  it("knows my text in what somebody else changed on top of it", async () => {
    const there = server();
    const store = there.open();
    there.answerFirst();
    there.mode("savedButNoAnswer");
    store.change(briefed("Mine"), { key: "build brief" });
    await tick();
    there.mode("ok");
    store.change(briefed("Mine, longer"), { key: "build brief" });
    await tick();
    there.other(summed("Theirs"));
    await tick();
    expect(store.read().both).toEqual([]);
    expect(briefOf(there.now())).toBe("Mine, longer");
    expect(there.now().workflow.summary).toBe("Theirs");
  });

  it("does not say Saved after Undo while the server may still have the change", async () => {
    const there = server();
    const store = there.open();
    there.answerFirst();
    there.mode("savedButNoAnswer");
    store.change(named("Mine"));
    await tick();
    there.mode("down");
    store.undo();
    await tick();
    expect(state(store)).toBe("Not saved yet.");
    there.mode("ok");
    there.push();
    await tick();
    expect(there.now().workflow.name).toBe(first.workflow.name);
    expect(state(store)).toBe("Saved.");
  });
});

// The server takes invisible signs out of the answers, so it can keep another one than was sent.
const cleaned = (drawing: Drawing): Drawing => ({
  ...drawing,
  values: Object.fromEntries(
    Object.entries(drawing.values).map(([id, text]) => [id, text.replaceAll("\u200b", "")]),
  ),
});
const answer = (drawing: Drawing | null) => drawing?.values["what_to_build"];

describe("an answer that the server keeps a little differently", () => {
  it.each(["news first", "answer first"])("is sent once (%s)", async (order) => {
    const there = server(cleaned);
    if (order === "answer first") there.answerFirst();
    const store = there.open();
    store.change(answered("what_to_build", "A page\u200b"));
    await tick();
    there.deliver();
    await tick();
    expect(there.calls()).toBe(1);
    expect(answer(there.now())).toBe("A page");
    expect(store.read().both).toEqual([]);
    expect(state(store)).toBe("Saved.");
  });

  it("is not sent again and again when only such a sign was added", async () => {
    const there = server(cleaned);
    const store = there.open();
    store.change(answered("what_to_build", "A page"));
    await tick();
    store.change(answered("what_to_build", "A page\u200b"));
    await tick();
    expect(there.calls()).toBe(2);
    expect(state(store)).toBe("Saved.");
  });
});

// What the step "build" has, and the drawing with those fields of it changed or taken out.
const build = (drawing: Drawing) => drawing.workflow.steps.find(({ id }) => id === "build");
const given =
  (agent: "codex" | "gemini", model?: string): Edit =>
  (drawing) => ({
    ...drawing,
    workflow: changeStep(drawing.workflow, "build", (step) => {
      if (step.kind !== "agent") return step;
      const { model: _, ...rest } = step;
      return model === undefined ? { ...rest, agent } : { ...rest, agent, model };
    }),
  });
const reviewed: Edit = (drawing) => ({
  ...drawing,
  workflow: addStepAfter(drawing.workflow, "build", "review", ["codex"]).workflow,
});

describe("a change of mine that arrived although its answer did not", () => {
  // Another window changes the summary, so that one piece of news brings both.
  it.each([
    ["a step added, then Undo", reviewed, null],
    ["a step taken out, then Undo", removed, null],
    ["a model picked, then another agent", given("codex", "opus"), given("gemini")],
    ["one agent picked, then another", given("codex"), given("gemini")],
  ])("is agreed on: %s", async (_, change, after) => {
    const there = server();
    const store = there.open();
    there.answerFirst();
    there.mode("savedButNoAnswer");
    store.change(change);
    await tick();
    there.mode("ok");
    if (after) store.change(after);
    else store.undo();
    await tick();
    const wanted = store.read().mine;
    there.other(summed("Theirs"));
    await tick();
    expect(store.read().both).toEqual([]);
    expect(there.now().workflow.steps).toEqual(wanted?.workflow.steps);
    expect(there.now().workflow.loops).toEqual(wanted?.workflow.loops);
    expect(build(there.now())).toBeDefined();
    expect(there.now().workflow.summary).toBe("Theirs");
  });
});

describe("Run", () => {
  it("sends only the number of the drawing that is on the screen", async () => {
    const there = server();
    there.answerFirst();
    const store = there.open();
    store.change(named("Mine"));
    await tick();
    const { blanks } = first.workflow;
    const values = Object.fromEntries(blanks.map(({ id, example }) => [id, example]));
    const filled = { ...first, values };
    // The answer to the save is here, the cards still draw number 1.
    expect(whyNotRun(store.read(), filled, 1)).toBe("Saving…");
    expect(whyNotRun(store.read(), filled, 2)).toBeNull();
  });
});

describe("a refusal of a change that was taken back", () => {
  it("leaves nothing that is not saved", async () => {
    const there = server();
    const store = there.open();
    there.hold();
    store.change(named("Mine"));
    store.undo();
    there.mode("refuses");
    there.go();
    await tick();
    expect(store.read().failed).toBeNull();
    expect(state(store)).not.toBe("Not saved yet.");
  });
});

describe("the text I am typing", () => {
  it("is a clash when somebody puts the earlier one back", async () => {
    const there = server();
    const store = there.open();
    store.change(briefed("Mine"), { key: "build brief" });
    await tick();
    there.other(briefed(briefOf(first) ?? ""));
    await tick();
    expect(store.read().both).toEqual([{ of: "step", stepId: "build", field: "brief" }]);
    expect(briefOf(store.read().mine)).toBe("Mine");
  });

  it("is not one when they change something else", async () => {
    const there = server();
    const store = there.open();
    store.change(answered("what_to_build", "A page"), { key: "answer what_to_build" });
    await tick();
    there.other(named("Theirs"));
    await tick();
    expect(store.read().both).toEqual([]);
  });
});

describe("a loop of mine to a step that they take out", () => {
  it("is named in one line, which the next change takes away", async () => {
    const there = server();
    const store = there.open();
    there.hold();
    store.change((now) => ({ ...now, workflow: setLoop(now.workflow, "proof", "review", 1) }));
    there.other((now) => ({ ...now, workflow: removeStep(now.workflow, "review") }));
    expect(store.read().loopGone).toContain('back to "Review the change" is gone');
    store.change(named("Mine"));
    expect(store.read().loopGone).toBeNull();
    there.go();
    await tick();
    expect(there.now().workflow.name).toBe("Mine");
  });
});

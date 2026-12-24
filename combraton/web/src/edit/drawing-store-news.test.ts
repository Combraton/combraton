import { describe, expect, it } from "@effect/vitest";

import {
  answered,
  briefed,
  briefOf,
  first,
  named,
  server,
  state,
  summed,
  tick,
} from "./drawing-store-testkit.ts";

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

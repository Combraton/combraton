import { describe, expect, it } from "@effect/vitest";

import type { DrawingStore } from "./drawing-store.ts";
import {
  answered,
  briefed,
  briefOf,
  named,
  removed,
  server,
  state,
  summed,
  tick,
  first,
} from "./drawing-store-testkit.ts";

// Types into a field as a person does: each letter goes after what the field shows.
function typist(store: DrawingStore) {
  return async (letters: string) => {
    for (const letter of letters) {
      const shown = store.read().mine?.workflow.name ?? "";
      store.change(named(shown + letter), { key: "name" });
      await tick();
    }
  };
}

describe("somebody else changes the drawing while a person types", () => {
  it("never puts a letter into their text", async () => {
    const there = server();
    there.quietly(named(""));
    const store = there.open();
    const type = typist(store);
    there.hold();
    await type("He");
    there.quietly(named("Theirs"));
    there.push();
    there.go();
    await tick();
    await type("llo world");
    expect(store.read().mine?.workflow.name).toBe("Hello world");
    expect(there.now().workflow.name).toBe("Theirs");
    expect(store.read().both).toEqual([{ of: "drawing", field: "name" }]);
    expect(state(store)).toBe("Not saved yet.");
  });

  it("keeps them apart also when every letter was saved before theirs arrived", async () => {
    const there = server();
    there.quietly(named(""));
    const store = there.open();
    const type = typist(store);
    await type("Hello ");
    there.other(named("Theirs"));
    await type("world");
    expect(store.read().mine?.workflow.name).toBe("Hello world");
    expect(there.now().workflow.name).toBe("Theirs");
    expect(store.read().both).toEqual([{ of: "drawing", field: "name" }]);
  });

  it("shows their text in a field that the person has left", async () => {
    const there = server();
    const store = there.open();
    store.change(named("Mine"), { key: "name" });
    await tick();
    store.leaveField();
    there.other(named("Theirs"));
    expect(store.read().mine?.workflow.name).toBe("Theirs");
    expect(store.read().both).toEqual([]);
  });

  it("does not undo their change with the letters typed before it", async () => {
    const there = server();
    const store = there.open();
    const type = typist(store);
    await type("Mi");
    there.other(summed("Their summary"));
    await type("ne");
    store.undo();
    await tick();
    store.undo();
    await tick();
    expect(there.now().workflow).toMatchObject({
      name: first.workflow.name,
      summary: "Their summary",
    });
  });

  it("keeps both when they changed another field, and says one line", async () => {
    const there = server();
    const store = there.open();
    there.quietly(summed("Their summary"));
    store.change(named("Mine"));
    await tick();
    there.push();
    await tick();
    expect(there.now().workflow).toMatchObject({ name: "Mine", summary: "Their summary" });
    expect(store.read().news).toBe("together");
    expect(state(store)).toBe("Saved.");
  });

  it("keeps a long brief when the step is removed elsewhere", async () => {
    const there = server();
    const store = there.open();
    const long = "A long brief that took ten minutes. ".repeat(3);
    there.hold();
    store.change(briefed(long), { key: "brief" });
    there.quietly(removed);
    there.push();
    there.go();
    await tick();
    expect(briefOf(store.read().mine)).toBe(long);
    expect(store.read().both).toEqual([{ of: "removed", stepId: "build", by: "theirs" }]);
    const [clash] = store.read().both;
    store.keepMine(clash!);
    await tick();
    expect(briefOf(there.now())).toBe(long);
    expect(state(store)).toBe("Saved.");
  });

  it("leaves a removed step out when the person says so, and Undo has the text still", async () => {
    const there = server();
    const store = there.open();
    store.change(briefed("Mine"));
    await tick();
    there.hold();
    store.change(briefed("Mine, longer"));
    there.quietly(removed);
    there.push();
    there.go();
    await tick();
    const [clash] = store.read().both;
    store.takeTheirs(clash!);
    await tick();
    expect(briefOf(there.now())).toBeUndefined();
    store.undo();
    await tick();
    expect(briefOf(there.now())).toBe("Mine, longer");
  });

  it("takes their text for a field when the person says so", async () => {
    const there = server();
    const store = there.open();
    there.quietly(named("Theirs"));
    store.change(named("Mine"));
    await tick();
    there.push();
    store.takeTheirs({ of: "drawing", field: "name" });
    await tick();
    expect(store.read().mine?.workflow.name).toBe("Theirs");
    expect(store.read().both).toEqual([]);
  });

  it("waits for the news when a save is refused before it arrives", async () => {
    const there = server();
    const store = there.open();
    there.quietly(summed("Theirs"));
    store.change(named("Mine"));
    await tick();
    expect(state(store)).toBe("Not saved yet.");
    expect(store.read().failed?.reason).toBe("notNow");
    there.push();
    await tick();
    expect(there.now().workflow).toMatchObject({ name: "Mine", summary: "Theirs" });
    expect(store.read().failed).toBeNull();
  });

  it("does not ask for ever when the server keeps refusing", async () => {
    const there = server();
    const store = there.open();
    there.mode("refuses");
    store.change(named("Mine"));
    await tick();
    there.push();
    await tick();
    expect(state(store)).toBe("Not saved yet.");
    there.mode("ok");
    await store.retry();
    expect(there.now().workflow.name).toBe("Mine");
  });

  it("keeps the answers of two windows to two blanks", async () => {
    const there = server();
    const one = there.open();
    const two = there.open();
    there.hold();
    one.change(answered("what", "A page"), { key: "what" });
    two.change(answered("proof", "npm test"), { key: "proof" });
    there.go();
    await tick();
    await tick();
    expect(there.now().values).toEqual({ what: "A page", proof: "npm test" });
  });
});

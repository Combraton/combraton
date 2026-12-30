import { describe, expect, it } from "@effect/vitest";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { watchUnsaved } from "../parts/warn-before-close.ts";
import { answered, first, named, server, state, summed, tick } from "./drawing-store-testkit.ts";
import { addStepAfter } from "./step-edits.ts";

describe("what is said about saving", () => {
  it("says Saving while a call is out, and Saved only after the server said so", async () => {
    const there = server();
    const store = there.open();
    expect(state(store)).toBeNull();
    there.hold();
    store.change(named("Mine"));
    expect(store.read().said).toBe("The steps do the same as before.");
    expect(state(store)).toBe("Saving…");
    there.go();
    await tick();
    expect(state(store)).toBe("Saved.");
  });

  it("says Saving for as long as the server does not answer", async () => {
    const there = server();
    const store = there.open();
    there.mode("never");
    store.change(named("Mine"));
    await tick();
    expect(state(store)).toBe("Saving…");
  });

  it("says Not saved yet, with the reason, when the connection is down", async () => {
    const there = server();
    const store = there.open();
    there.mode("down");
    store.change(named("Mine"));
    await tick();
    expect(state(store)).toBe("Not saved yet.");
    expect(store.read().failed?.message).toBe("The connection was lost.");
  });

  it("goes out again by itself when the server is heard of again", async () => {
    const there = server();
    const store = there.open();
    there.mode("down");
    store.change(named("Mine"));
    await tick();
    there.mode("ok");
    there.push();
    await tick();
    expect(there.now().workflow.name).toBe("Mine");
    expect(state(store)).toBe("Saved.");
  });
});

describe("a page that was left", () => {
  beforeEach(() => vi.stubGlobal("window", new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());

  const places = () => {
    let now: readonly string[] = [];
    watchUnsaved((next) => (now = next))();
    return now;
  };
  const left = () => {
    const there = server();
    const store = there.open(false);
    store.place = "The drawing of Retry failed pickup messages";
    return { there, store };
  };

  it("holds back a close until its last change has arrived", async () => {
    const { there, store } = left();
    there.hold();
    store.change(named("Mine"));
    expect(places()).toEqual(["The drawing of Retry failed pickup messages"]);
    there.go();
    await tick();
    expect(places()).toEqual([]);
  });

  it.each(["refuses", "down"] as const)(
    "holds back a close when the server %s, until the change is taken back",
    async (mode) => {
      const { there, store } = left();
      there.mode(mode);
      store.change(named("Mine"));
      await tick();
      expect(places()).toHaveLength(1);
      there.mode("ok");
      store.undo();
      await tick();
      expect(places()).toEqual([]);
    },
  );
});

describe("a save whose answer was lost", () => {
  it("counts as saved, and nothing is made twice", async () => {
    const there = server();
    const store = there.open();
    there.mode("savedButNoAnswer");
    store.change((drawing) => ({
      ...drawing,
      workflow: addStepAfter(drawing.workflow, "build", "review", ["claude", "codex"]).workflow,
    }));
    await tick();
    expect(state(store)).toBe("Saved.");
    expect(store.read().failed).toBeNull();
    expect(there.now().workflow.steps).toHaveLength(first.workflow.steps.length + 1);
  });

  it("is no clash with what is typed after it", async () => {
    const there = server();
    const store = there.open();
    there.hold();
    there.mode("savedButNoAnswer");
    store.change(named("A"), { key: "name" });
    store.change(named("AB"), { key: "name" });
    there.go();
    await tick();
    expect(store.read().both).toEqual([]);
    expect(there.now().workflow.name).toBe("AB");
  });
});

describe("Undo", () => {
  it("undoes the letters of one field together, and does them again", async () => {
    const there = server();
    const store = there.open();
    store.change(named("N"), { key: "name" });
    store.change(named("New"), { key: "name" });
    store.change(answered("what", "x"));
    await tick();
    store.undo();
    await tick();
    expect(there.now().values).toEqual({});
    expect(there.now().workflow.name).toBe("New");
    store.undo();
    await tick();
    expect(there.now().workflow.name).toBe(first.workflow.name);
    store.redo();
    await tick();
    expect(there.now().workflow.name).toBe("New");
    expect(store.read().said).toBe("Done again. The steps do the same as before.");
  });

  it("never takes away what somebody else did", async () => {
    const there = server();
    const store = there.open();
    store.change(named("Mine"));
    await tick();
    there.hold();
    store.undo();
    there.quietly(summed("Their summary"));
    there.push();
    there.go();
    await tick();
    await tick();
    expect(there.now().workflow).toMatchObject({
      name: first.workflow.name,
      summary: "Their summary",
    });
  });

  it("leaves a field that was changed elsewhere since, and says so", async () => {
    const there = server();
    const store = there.open();
    store.change(named("Mine"));
    await tick();
    there.other(named("Theirs"));
    store.undo();
    await tick();
    expect(there.now().workflow.name).toBe("Theirs");
    expect(store.read().said).toBe("Nothing to undo there. It was changed somewhere else since.");
  });
});

describe("news of the drawing", () => {
  it("shows what another window saved, and says so", () => {
    const there = server();
    const store = there.open();
    there.other(named("Theirs"));
    expect(store.read().mine?.workflow.name).toBe("Theirs");
    expect(store.read().news).toBe("elsewhere");
  });

  it("says nothing where only the number is new, and has nothing to undo", () => {
    const store = server().open();
    const { version } = store.read();
    store.pressed(true);
    store.see(first, version + 1);
    expect(store.read()).toMatchObject({ version: version + 1, news: null, past: [] });
    // The press is over, so what somebody else does next is news again.
    store.see(named("Theirs")(first), version + 2);
    expect(store.read()).toMatchObject({ news: "elsewhere", past: [] });
  });

  it("does not count an agent's new drawing that was asked for as a surprise", () => {
    const there = server();
    const store = there.open();
    store.ask({ before: first, shown: first.workflow, lastChange: null, drawnAt: null });
    there.other(named("Drawn anew"));
    expect(store.read().news).toBeNull();
  });

  it.each(["news first", "answer first"])(
    "takes a drawing that somebody took back to what it was (%s)",
    async (order) => {
      const there = server();
      if (order === "answer first") there.answerFirst();
      const store = there.open();
      store.change(named("Mine"));
      await tick();
      there.push();
      there.other(named(first.workflow.name));
      expect(store.read().mine?.workflow.name).toBe(first.workflow.name);
      expect(store.read().version).toBe(3);
    },
  );

  it("drops news that is older than what it knows", async () => {
    const there = server();
    there.answerFirst();
    const store = there.open();
    store.change(named("Mine"));
    await tick();
    store.see(first, 1);
    expect(store.read().mine?.workflow.name).toBe("Mine");
    expect(state(store)).toBe("Saved.");
  });
});

describe("what is said after going back", () => {
  it("says that, and not what the drawing has again", () => {
    const store = server().open();
    store.change(named("Theirs"), { say: "Back to the drawing from before you asked." });
    expect(store.read().said).toBe("Back to the drawing from before you asked.");
  });
});

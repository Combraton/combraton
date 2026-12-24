import { builtInTemplates, type Workflow } from "@combraton/drawing";
import { CallError } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { type Drawing, DrawingStore, type Edit } from "./drawing-store.ts";

const [template] = builtInTemplates;
if (!template) throw new Error("There is no built-in template.");
const first: Drawing = { workflow: template.workflow, values: {} };

const named =
  (name: string): Edit =>
  (drawing) => ({
    ...drawing,
    workflow: { ...drawing.workflow, name },
  });
const answered =
  (text: string): Edit =>
  (drawing) => ({ ...drawing, values: { what: text } });

// A server that keeps what it is sent, and refuses an edit of a drawing that is not there any more.
function server() {
  let now = first;
  const sent: string[] = [];
  let trouble: CallError | null = null;
  const save = async (basedOn: Workflow, next: Drawing) => {
    if (trouble) throw trouble;
    if (basedOn !== now.workflow) {
      throw new CallError({ reason: "notNow", message: "Changed elsewhere.", nextAction: "Look." });
    }
    now = next;
    sent.push(next.workflow.name);
  };
  return {
    save,
    sent,
    now: () => now,
    otherWindow: (edit: Edit) => (now = edit(now)),
    fail: (error: CallError | null) => (trouble = error),
  };
}

const tick = () =>
  Promise.resolve()
    .then(() => Promise.resolve())
    .then(() => Promise.resolve());

async function started() {
  const there = server();
  const store = new DrawingStore(there.save);
  store.see(first);
  return { there, store };
}

describe("saving edits", () => {
  it("saves each change at once, one after the other", async () => {
    const { there, store } = await started();
    store.change(named("A"));
    store.change(named("AB"));
    store.change(named("ABC"));
    await tick();
    await tick();
    // The letters typed while the first call was out go together in the next one.
    expect(there.sent).toEqual(["A", "ABC"]);
    expect(store.read().saving).toBe(false);
    store.see(there.now());
    expect(store.read().local).toBeNull();
  });

  it("says after each change what is different", async () => {
    const { store } = await started();
    store.change(named("Another name"));
    expect(store.read().said).toBe("Saved. The same will happen as before.");
    store.change((drawing) => ({
      ...drawing,
      workflow: { ...drawing.workflow, steps: drawing.workflow.steps.slice(0, 3), loops: [] },
    }));
    expect(store.read().said).toBe("You are no longer asked at the end, and 1 more change.");
  });

  it("undoes the letters of one field together, and does them again", async () => {
    const { there, store } = await started();
    store.change(named("N"), { key: "name" });
    store.change(named("New"), { key: "name" });
    store.change(answered("x"));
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
    expect(store.read().said).toBe("Done again. Saved. The same will happen as before.");
  });
});

describe("two windows", () => {
  it("shows what the other one saved, and says so", async () => {
    const { there, store } = await started();
    there.otherWindow(named("Theirs"));
    store.see(there.now());
    expect(store.read().elsewhere).toBe(true);
    expect(store.read().past).toEqual([]);
  });

  it("overwrites nothing, and keeps what was typed to make the change once more", async () => {
    const { there, store } = await started();
    there.otherWindow(named("Theirs"));
    store.change(answered("my words"), { key: "what", typed: "my words" });
    await tick();
    expect(there.now().values).toEqual({});
    expect(store.read().refused?.typed).toBe("my words");
    expect(store.read().local).toBeNull();
    store.see(there.now());
    store.again();
    await tick();
    expect(there.now()).toEqual({
      workflow: { ...first.workflow, name: "Theirs" },
      values: { what: "my words" },
    });
  });

  it("does not count an agent's new drawing that was asked for as a surprise", async () => {
    const { there, store } = await started();
    store.expectsAnother = true;
    there.otherWindow(named("Drawn anew"));
    store.see(there.now());
    expect(store.read().elsewhere).toBe(false);
  });
});

describe("a change that could not be saved", () => {
  it("stays on screen until it can be", async () => {
    const { there, store } = await started();
    there.fail(new CallError({ reason: "failed", message: "Lost.", nextAction: "Try again." }));
    store.change(named("Kept"));
    await tick();
    expect(store.read().failed?.message).toBe("Lost.");
    store.see(first);
    expect(store.read().local?.workflow.name).toBe("Kept");
    there.fail(null);
    await store.flush();
    expect(there.sent).toEqual(["Kept"]);
  });
});

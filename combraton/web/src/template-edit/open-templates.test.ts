import { builtInTemplates, type Template, type Workflow } from "@combraton/drawing";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";

import { watchUnsaved } from "../parts/warn-before-close.ts";
import type { TemplateStore } from "./template-store.ts";
import {
  changesOf,
  closeTemplate,
  isNewId,
  openNewTemplate,
  openTemplate,
} from "./open-templates.ts";

const [builtIn] = builtInTemplates;
if (!builtIn) throw new Error("There is no built-in template.");
const mine: Template = { ...builtIn, templateId: "mine", from: "yours" };
const others: Workflow = { ...mine.workflow, useWhen: "Somebody else wrote this." };

const rename = (store: TemplateStore, name: string, key?: string) =>
  store.change(
    (now) => ({ ...now, workflow: { ...now.workflow, name } }),
    key === undefined ? {} : { key },
  );
const nameIn = (store: TemplateStore) => store.read().mine.workflow.name;

const listOf = (...templates: Template[]) => ({ templates, broken: [] });

// Sends what is there now, as "Save template" does. `there` is what the server had before.
const send = (store: TemplateStore, ...there: Template[]) => store.send(listOf(...there));

const places = () => {
  let now: readonly string[] = [];
  watchUnsaved((next) => (now = next))();
  return now;
};

let last = 0;
// Each test has a project of its own, because a window keeps what is changed.
function open(template: Template = mine) {
  last += 1;
  const projectId = `project-${last}`;
  return { projectId, store: openTemplate(projectId, template) };
}

describe("a template that is being changed", () => {
  it("holds a change until it is taken back, saved or dropped", () => {
    const { projectId, store } = open();
    expect(changesOf(projectId, "mine")).toBeNull();
    rename(store, "Another");
    expect(changesOf(projectId, "mine")).toBe(store);
    store.undo();
    expect(changesOf(projectId, "mine")).toBeNull();
    store.redo();
    expect(nameIn(store)).toBe("Another");
    closeTemplate(projectId, "mine");
    expect(changesOf(projectId, "mine")).toBeNull();
    expect(nameIn(openTemplate(projectId, mine))).toBe(mine.workflow.name);
  });

  it("takes back the letters of one field together, and those typed later alone", () => {
    const { store } = open();
    for (const name of ["A", "An", "Ano"]) rename(store, name, "name");
    store.leaveField();
    rename(store, "Anot", "name");
    store.undo();
    expect(nameIn(store)).toBe("Ano");
    store.undo();
    expect(nameIn(store)).toBe(mine.workflow.name);
    expect(store.read().past).toEqual([]);
  });

  it("is a copy with its own name when it comes with the app", () => {
    const { projectId, store } = open(builtIn);
    expect(nameIn(store)).toBe(`${builtIn.workflow.name} (yours)`);
    expect(changesOf(projectId, builtIn.templateId)).toBeNull();
    // The app can bring another one with an update. The copy has nothing to lose by that.
    store.compare(listOf({ ...builtIn, workflow: others }));
    expect(store.read().elsewhere).toBeNull();
  });

  it("is not lost before it was ever saved, even without a change", () => {
    const projectId = "project-new";
    const id = openNewTemplate(projectId, { workflow: others, problems: [], canRun: true }, others);
    expect([isNewId(id), isNewId("mine")]).toEqual([true, false]);
    expect(changesOf(projectId, id)?.read().mine.workflow).toEqual(others);
    closeTemplate(projectId, id);
    expect(changesOf(projectId, id)).toBeNull();
  });
});

describe("a template that somebody else changed meanwhile", () => {
  const changed: Template = { ...mine, workflow: others };

  it("is said, and the person's own can go over it", () => {
    const { store } = open();
    rename(store, "Another");
    store.compare(listOf(mine));
    expect(store.read().elsewhere).toBeNull();
    store.compare(listOf(changed));
    expect(store.read().elsewhere).toEqual({ is: "changed", template: changed });
    store.keepMine();
    expect(store.read()).toMatchObject({ saved: changed, elsewhere: null });
    expect(nameIn(store)).toBe("Another");
  });

  it("can take the place of the person's own, and one step back brings that again", () => {
    const { projectId, store } = open();
    rename(store, "Another");
    store.compare(listOf(changed));
    store.takeTheirs();
    expect(store.read().mine.workflow).toEqual(others);
    expect(changesOf(projectId, "mine")).toBeNull();
    store.undo();
    expect(nameIn(store)).toBe("Another");
    expect(store.read().saved).toEqual(changed);
    expect(changesOf(projectId, "mine")).toBe(store);
  });

  it("becomes a new one when it was removed", () => {
    const { store } = open();
    store.compare(listOf());
    expect(store.read().elsewhere).toEqual({ is: "gone" });
    store.keepMine();
    expect(store.read()).toMatchObject({ from: "new", saved: null, elsewhere: null });
    store.compare(listOf());
    expect(store.read().elsewhere).toBeNull();
  });

  it("is not called removed when only its file is broken", () => {
    const { store } = open({ ...mine, from: "project" });
    store.compare({ templates: [], broken: [{ file: "mine", text: "It is cut off." }] });
    expect(store.read().elsewhere).toEqual({ is: "broken", text: "It is cut off." });
    store.compare(listOf(mine));
    expect(store.read().elsewhere).toBeNull();
  });
});

describe("a template that was sent to be saved", () => {
  const savedOf = (
    store: TemplateStore,
    from: Template["from"],
    templateId = "mine",
  ): Template => ({
    templateId,
    from,
    workflow: store.read().mine.workflow,
  });

  it("holds only what the person changed after it was sent", () => {
    const { projectId, store } = open(builtIn);
    rename(store, "Sent");
    send(store, mine);
    const saved = savedOf(store, "yours", "copy");
    expect(store.isUnsaved()).toBe(true);
    rename(store, "Later");
    expect(store.savedAs(saved)).toBe(false);
    expect(store.read()).toMatchObject({ from: "yours", saved, sent: null, wentOn: true });
    expect(nameIn(store)).toBe("Later");
    expect(changesOf(projectId, builtIn.templateId)).toBe(store);
    store.undo();
    expect(changesOf(projectId, builtIn.templateId)).toBeNull();
  });

  it("is all saved when nothing came after it", () => {
    const { projectId, store } = open();
    rename(store, "Sent");
    send(store, mine);
    expect(store.savedAs(savedOf(store, "yours"))).toBe(true);
    expect(changesOf(projectId, "mine")).toBeNull();
  });

  it("is found in the list when its answer was lost, and is nobody else's", () => {
    const { store } = open();
    rename(store, "Sent");
    send(store, mine);
    const there = savedOf(store, "yours");
    expect(store.sentIn(listOf(mine))).toBeUndefined();
    expect(store.sentIn(listOf(there))).toBe(there);
    store.compare(listOf(there));
    expect(store.read().elsewhere).toBeNull();
  });

  it("does not come back when the person left before the answer", () => {
    const { projectId, store } = open();
    rename(store, "Sent");
    send(store, mine);
    const saved = savedOf(store, "yours");
    rename(store, "Later");
    closeTemplate(projectId, "mine");
    store.savedAs(saved);
    expect(changesOf(projectId, "mine")).toBeNull();
  });

  it("is not one of somebody else with the same drawing, nor one that was there before", () => {
    const { store } = open(builtIn);
    const before = savedOf(store, "yours", "before");
    send(store, before);
    const theirs = savedOf(store, "project", "theirs");
    expect(store.sentIn(listOf(before, theirs))).toBeUndefined();
    const own = savedOf(store, "yours", "own");
    expect(store.sentIn(listOf(before, theirs, own))).toBe(own);
    // Of two that are new, nobody can say which is the person's own.
    expect(store.sentIn(listOf(own, savedOf(store, "yours", "own-2")))).toBeUndefined();
  });

  it("is looked for among the shared ones when it was to be shared", () => {
    const { store } = open(builtIn);
    store.shareIt(true);
    send(store);
    store.shareIt(false);
    const file = savedOf(store, "project", "file");
    expect(store.sentIn(listOf(savedOf(store, "yours", "own"), file))).toBe(file);
  });

  it("keeps a tick at sharing that was set or taken away meanwhile, as a change", () => {
    for (const isShared of [false, true]) {
      const { projectId, store } = open(builtIn);
      store.shareIt(isShared);
      send(store);
      store.shareIt(!isShared);
      expect(store.savedAs(savedOf(store, isShared ? "project" : "yours", "copy"))).toBe(false);
      expect(store.read()).toMatchObject({ share: !isShared, wentOn: true });
      expect(changesOf(projectId, builtIn.templateId)).toBe(store);
    }
  });
});

describe("what holds back a close of the app", () => {
  beforeEach(() => vi.stubGlobal("window", new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());

  it("is a template that was never saved, by its name, until it is dropped", () => {
    const id = openNewTemplate("new", { workflow: null, problems: [], canRun: false }, others);
    expect(places()).toEqual([`The template “${others.name}”`]);
    closeTemplate("new", id);
    expect(places()).toEqual([]);
  });

  it("is half a key of a blank, and a save without an answer", () => {
    const { store } = open();
    store.typeHalf(true);
    expect(places()).toEqual([`The template “${mine.workflow.name}”`]);
    store.typeHalf(false);
    expect(places()).toEqual([]);
    rename(store, "Another");
    send(store);
    store.undo();
    expect(places()).toEqual([`The template “${mine.workflow.name}”`]);
    store.notSaved();
    expect(places()).toEqual([]);
  });

  it("is over once it is saved, also when the server answers after the person left", () => {
    const { projectId, store } = open();
    rename(store, "Another");
    send(store);
    closeTemplate(projectId, "mine");
    expect(places()).toEqual([]);
    store.savedAs({ ...mine, workflow: store.read().mine.workflow });
    rename(store, "Late");
    expect(places()).toEqual([]);
  });
});

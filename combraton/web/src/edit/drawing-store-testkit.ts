// A pretend server for the tests of the drawing store, and the edits that they make.
import { builtInTemplates } from "@combraton/drawing";
import { CallError } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import type { Drawing } from "./bring-together.ts";
import { DrawingStore, type Edit } from "./drawing-store.ts";
import { savedWord } from "./saving-words.ts";
import { removeStep, changeStep } from "./step-edits.ts";

const [template] = builtInTemplates;
if (!template) throw new Error("There is no built-in template.");
/** The drawing that every test starts from. */
export const first: Drawing = { workflow: template.workflow, values: {} };

const lost = () =>
  new CallError({ reason: "failed", message: "The connection was lost.", nextAction: "Wait." });
const changedElsewhere = () =>
  new CallError({
    reason: "notNow",
    message: "This drawing was changed somewhere else in the meantime.",
    nextAction: "Look.",
  });

// News to every window: at once, or on its way until `deliver` lets the oldest of it arrive.
function newsTo(windows: readonly DrawingStore[]) {
  const onTheWay: (readonly [Drawing, number])[] = [];
  const tell = (drawing: Drawing, version: number) =>
    windows.forEach((store) => store.see(drawing, version));
  return {
    tell,
    queue: (drawing: Drawing, version: number) => onTheWay.push([drawing, version]),
    deliver: () => {
      const next = onTheWay.shift();
      if (next) tell(...next);
    },
  };
}

// The line to the server: calls on it wait, get lost, lose their answer or are refused.
function line() {
  let mode: "ok" | "down" | "savedButNoAnswer" | "never" | "refuses" = "ok";
  let held: (() => void)[] | null = null;
  let calls = 0;
  return {
    /** How often the server was called. */
    calls: () => calls,
    mode: (next: typeof mode) => (mode = next),
    hold: () => (held = []),
    go: () => {
      const waiting = held ?? [];
      held = null;
      for (const go of waiting) go();
    },
    /** What happens to a call before the server has it. */
    before: async () => {
      calls += 1;
      const waiting = held;
      if (waiting) await new Promise<void>((go) => waiting.push(go));
      if (mode === "never") return new Promise<never>(() => {});
      if (mode === "down") throw lost();
      if (mode === "refuses") throw changedElsewhere();
    },
    /** What happens to its answer. */
    after: () => {
      if (mode === "savedButNoAnswer") throw lost();
    },
  };
}

/**
 * A server that numbers its drawings, refuses an edit of one that is not there any more, and tells
 * every window: before it answers, or only when `push` or `deliver` says so. `keeps` is what it makes
 * of a drawing that it saves.
 */
export function server(keeps: Edit = (drawing) => drawing) {
  let now = first;
  let version = 1;
  let newsFirst = true;
  const windows: DrawingStore[] = [];
  const news = newsTo(windows);
  const wire = line();
  const push = () => news.tell(now, version);
  const change = (next: Drawing) => {
    if (Equal.equals(next, now)) return;
    now = next;
    version += 1;
  };
  const save = async (basedOn: number, next: Drawing) => {
    await wire.before();
    if (basedOn !== version) throw changedElsewhere();
    change(keeps(next));
    const answer = { version };
    if (newsFirst) push();
    else news.queue(now, version);
    wire.after();
    return answer;
  };
  return {
    /** `onScreen` is false when the person went to another page and the store lives on. */
    open: (onScreen = true) => {
      const store = new DrawingStore(save);
      if (onScreen) store.subscribe(() => {});
      store.see(now, version);
      windows.push(store);
      return store;
    },
    now: () => now,
    /** Another window or an agent saves, and this page hears of it. */
    other: (edit: Edit) => {
      change(edit(now));
      push();
    },
    /** The same, but the news has not arrived yet. */
    quietly: (edit: Edit) => {
      change(edit(now));
      news.queue(now, version);
    },
    push,
    deliver: news.deliver,
    /** From now on the answer to a save comes first, and its news when it is delivered. */
    answerFirst: () => (newsFirst = false),
    ...wire,
  };
}

/** Lets every call that is on its way be answered. */
export const tick = async () => {
  for (let turn = 0; turn < 12; turn += 1) await Promise.resolve();
};

/** The drawing with another name. */
export const named =
  (name: string): Edit =>
  (drawing) => ({ ...drawing, workflow: { ...drawing.workflow, name } });
/** The drawing with another summary. */
export const summed =
  (summary: string): Edit =>
  (drawing) => ({ ...drawing, workflow: { ...drawing.workflow, summary } });
/** The step "build" with another brief. */
export const briefed =
  (brief: string): Edit =>
  (drawing) => ({
    ...drawing,
    workflow: changeStep(drawing.workflow, "build", (step) =>
      step.kind === "agent" ? { ...step, brief } : step,
    ),
  });
/** One blank answered. */
export const answered =
  (blank: string, text: string): Edit =>
  (drawing) => ({ ...drawing, values: { ...drawing.values, [blank]: text } });
/** The drawing without the step "build". */
export const removed: Edit = (drawing) => ({
  ...drawing,
  workflow: removeStep(drawing.workflow, "build"),
});

/** What the step "build" is asked to do. */
export const briefOf = (drawing: Drawing | null) => {
  const step = drawing?.workflow.steps.find(({ id }) => id === "build");
  return step?.kind === "agent" ? step.brief : undefined;
};
/** What the page says about saving. */
export const state = (store: DrawingStore) => savedWord(store.read());

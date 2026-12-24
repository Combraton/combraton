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

/** A server that refuses an edit of a drawing that is not there any more, and tells every window. */
export function server() {
  let now = first;
  let mode: "ok" | "down" | "savedButNoAnswer" | "never" | "refuses" = "ok";
  let held: (() => void)[] | null = null;
  const windows: DrawingStore[] = [];
  const push = () => windows.forEach((store) => store.see(now));
  const accept = (basedOn: Drawing, next: Drawing) => {
    if (!Equal.equals(basedOn, now)) throw changedElsewhere();
    now = next;
    push();
  };
  const save = async (basedOn: Drawing, next: Drawing) => {
    const waiting = held;
    if (waiting) await new Promise<void>((go) => waiting.push(go));
    if (mode === "never") return new Promise<never>(() => {});
    if (mode === "down") throw lost();
    if (mode === "refuses") throw changedElsewhere();
    accept(basedOn, next);
    if (mode === "savedButNoAnswer") throw lost();
  };
  return {
    open: () => {
      const store = new DrawingStore(save);
      store.subscribe(() => {});
      store.see(now);
      windows.push(store);
      return store;
    },
    now: () => now,
    /** Another window or an agent saves, and this page hears of it. */
    other: (edit: Edit) => {
      now = edit(now);
      push();
    },
    /** The same, but the news has not arrived yet. */
    quietly: (edit: Edit) => (now = edit(now)),
    push,
    mode: (next: typeof mode) => (mode = next),
    hold: () => (held = []),
    go: () => {
      const waiting = held ?? [];
      held = null;
      for (const go of waiting) go();
    },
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

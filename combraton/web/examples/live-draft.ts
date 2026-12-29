// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- Plain examples with no Effect runtime.
// A server for one drawing that keeps what it is sent, so that editing can be tried out.
import { checkWorkflow, describeChange, type Workflow } from "@combraton/drawing";
import { CallError, type WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import type { Calls } from "../src/index.ts";
import type { Answers } from "./lane.ts";
import { mending } from "./live-mender.ts";
import { decided, isTaken, writesStep } from "./live-writer.ts";

const elsewhere = () =>
  new CallError({
    reason: "notNow",
    message: "This drawing was changed somewhere else in the meantime.",
    nextAction: "Look at it again, then make your change once more.",
  });

// The agent that drew is still named, and draws no more.
const done = ({ drawnBy }: WorkView) => drawnBy && { ...drawnBy, isDrawing: false };

// The agent takes a moment and then hands in another drawing.
const askedFor =
  (
    now: () => WorkView,
    change: (next: Partial<WorkView>) => void,
    redraw: (workflow: Workflow) => Workflow,
  ): Calls["askForChange"] =>
  async ({ mends }) => {
    if (mends) {
      writesStep(now, change, mends.stepId);
      return {};
    }
    const before = now().workflow;
    const startedAt = new Date().toISOString();
    change({
      state: "drawing",
      drawnBy: { agent: "claude", isDrawing: true, chatId: "drawing-chat", startedAt },
    });
    setTimeout(() => {
      if (now().state !== "drawing") return;
      const workflow = before && redraw(before);
      const said = before && workflow && describeChange(before, workflow);
      const lastChange = said ?? "The drawing is as it was.";
      change({ state: "draft", workflow, lastChange, drawnBy: done(now()) });
    }, 1500);
    return {};
  };

// The person stops the agent, or has decided on the words that it wrote.
function stopped(work: WorkView): Partial<WorkView> {
  if (work.drawnBy?.mends) return decided(work);
  const lastChange = "The drawing is as it was. You stopped Claude Code.";
  const next = work.workflow
    ? { state: "draft" as const, lastChange }
    : { state: "couldNotDraw" as const };
  return { ...next, drawnBy: done(work) };
}

/**
 * The calls of one example whose drawing changes. `redraw` is what an agent makes of it, `meanwhile`
 * what another window does just before the first change arrives.
 */
export function liveDraft(
  first: WorkView,
  redraw: (workflow: Workflow) => Workflow = (workflow) => workflow,
  meanwhile?: (workflow: Workflow) => Workflow,
): Answers {
  let work = first;
  let other = meanwhile;
  const listeners = new Set<Parameters<Calls["watchWork"]>[1]>();
  const change = (next: Partial<WorkView>) => {
    const changed = { ...work, ...next };
    // The number goes up when the drawing or an answer is another one, as on the server.
    const isOther = !Equal.equals([changed.workflow, changed.values], [work.workflow, work.values]);
    const version = work.version + (isOther ? 1 : 0);
    const { problems, canRun } = changed.workflow
      ? checkWorkflow(changed.workflow, "person")
      : { problems: changed.problems, canRun: false };
    const isBusy = changed.drawnBy?.isDrawing === true;
    work = { ...changed, problems, canRun: canRun && !isBusy, version };
    for (const listener of listeners) listener({ type: "whole", work });
  };
  const close = (next: Partial<WorkView>) => {
    const { proposal: _closed, ...rest } = work;
    work = rest;
    change(next);
  };
  return {
    ...mending(() => work, change, close),
    watchWork: (_input, onUpdate) => {
      listeners.add(onUpdate);
      onUpdate({ type: "whole", work });
      return () => listeners.delete(onUpdate);
    },
    changeWorkflow: async ({ basedOn, workflow, values }) => {
      if (other && work.workflow) change({ workflow: other(work.workflow) });
      other = undefined;
      if (basedOn !== work.version) throw elsewhere();
      const sentence = work.workflow && describeChange(work.workflow, workflow);
      change({ workflow, values, lastChange: sentence ?? work.lastChange });
      if (isTaken(work)) change(decided(work));
      return { problems: work.problems, canRun: work.canRun, change: null, version: work.version };
    },
    askForChange: askedFor(() => work, change, redraw),
    stopDrawing: async ({ seen }) => {
      const { startedAt, isDrawing } = work.drawnBy ?? {};
      const isBehind = seen && (seen.startedAt !== startedAt || seen.isDrawing !== isDrawing);
      if (!isBehind) change(stopped(work));
      return {};
    },
  };
}

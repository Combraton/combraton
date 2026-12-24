// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- Plain examples with no Effect runtime.
// A server for one drawing that keeps what it is sent, so that editing can be tried out.
import { checkWorkflow, describeChange, type Workflow } from "@combraton/drawing";
import { CallError, type WorkRow, type WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import type { Calls } from "../src/index.ts";
import type { Answers } from "./lane.ts";

const elsewhere = () =>
  new CallError({
    reason: "notNow",
    message: "This drawing was changed somewhere else in the meantime.",
    nextAction: "Look at it again, then make your change once more.",
  });

/** The calls of one example whose drawing changes. `redraw` is what an agent makes of it. */
export function liveDraft(
  first: WorkView,
  redraw: (workflow: Workflow) => Workflow = (workflow) => workflow,
): Answers {
  let work = first;
  const listeners = new Set<Parameters<Calls["watchWork"]>[1]>();
  const change = (next: Partial<WorkView>) => {
    const changed = { ...work, ...next };
    const { problems, canRun } = changed.workflow
      ? checkWorkflow(changed.workflow, "person")
      : { problems: changed.problems, canRun: false };
    work = { ...changed, problems, canRun };
    for (const listener of listeners) listener({ type: "whole", work });
  };
  return {
    watchWork: (_input, onUpdate) => {
      listeners.add(onUpdate);
      onUpdate({ type: "whole", work });
      return () => listeners.delete(onUpdate);
    },
    changeWorkflow: async ({ basedOn, workflow, values }) => {
      if (!Equal.equals(basedOn, work.workflow)) throw elsewhere();
      const sentence = basedOn && describeChange(basedOn, workflow);
      change({ workflow, values, lastChange: sentence ?? work.lastChange });
      return { problems: work.problems, canRun: work.canRun, change: null };
    },
    askForChange: async () => {
      const before = work.workflow;
      change({ state: "drawing" });
      setTimeout(() => {
        const workflow = before && redraw(before);
        const said = before && workflow && describeChange(before, workflow);
        change({ state: "draft", workflow, lastChange: said ?? "The drawing is as it was." });
      }, 1500);
      return {};
    },
    archiveWork: async ({ archived }) => {
      if (archived) change({ state: "couldNotDraw", workflow: null });
      return {};
    },
  };
}

/** The list of work with the one that an agent draws right now, and the chat of that agent. */
export function drawingRows({ workId, projectId, title }: WorkView): Answers {
  return {
    watchAllWork: (_input, onUpdate) => {
      const row: WorkRow = {
        workId,
        projectId,
        title,
        state: "drawing",
        stepsDone: 0,
        steps: 0,
        requests: 0,
        now: "Claude is drawing.",
        updatedAt: new Date(Date.now() - 40_000).toISOString(),
        archived: false,
        chats: [{ stepId: "", name: "The drawing", chatId: `${workId}-chat` }],
      };
      onUpdate({ type: "whole", rows: [row] });
      return () => undefined;
    },
  };
}

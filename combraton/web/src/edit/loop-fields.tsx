import type { Step, Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing, DrawingStore } from "./drawing-store.ts";
import { laterSteps, setLoop } from "./step-edits.ts";

const limits = [1, 2, 3, 4, 5];

// The steps before this one that change files, and where its loop goes now.
function targetsOf(workflow: Workflow, step: Step, backTo: string | undefined): readonly Step[] {
  if (step.kind !== "review" && step.kind !== "check") return [];
  return workflow.steps.filter(
    (other) =>
      other.id === backTo ||
      (other.kind === "agent" &&
        other.files === "changes" &&
        laterSteps(workflow, other.id).has(step.id)),
  );
}

/**
 * A review or a check can send the work back to an earlier step that changes files. This says where
 * to, and how often at most.
 */
export function LoopFields({
  step,
  drawing,
  store,
}: {
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
}) {
  const { workflow, values } = drawing;
  const loop = workflow.loops.find(({ from }) => from === step.id);
  const targets = targetsOf(workflow, step, loop?.backTo);
  if (targets.length === 0) return null;
  const set = (backTo: string | null, max: number) =>
    store.change((now) => ({ ...now, workflow: setLoop(now.workflow, step.id, backTo, max) }));
  const when = step.kind === "review" ? "If it finds problems" : "If the command fails";
  return (
    <div className="flex flex-wrap gap-3">
      <Field label={`${when}, send the work back to`}>
        <select
          value={loop?.backTo ?? ""}
          onChange={(event) => set(event.target.value || null, loop?.max ?? 3)}
          className={fieldLook}
        >
          <option value="">Nowhere</option>
          {targets.map((target) => (
            <option key={target.id} value={target.id}>
              {filled(target.name, workflow, values)}
            </option>
          ))}
        </select>
      </Field>
      {loop ? (
        <Field label="At most this often">
          <select
            value={loop.max}
            onChange={(event) => set(loop.backTo, Number(event.target.value))}
            className={fieldLook}
          >
            {limits.map((limit) => (
              <option key={limit} value={limit}>
                {limit === 1 ? "1 time" : `${limit} times`}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
    </div>
  );
}

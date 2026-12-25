import { type Step, stepsAfter, type Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";
import { setLoop } from "./step-edits.ts";

const limits = [1, 2, 3, 4, 5];

// The steps before this one that change files, and where its loop goes now.
function targetsOf(workflow: Workflow, step: Step, backTo: string | undefined): readonly Step[] {
  if (step.kind !== "review" && step.kind !== "check") return [];
  return workflow.steps.filter(
    (other) =>
      other.id === backTo ||
      (other.kind === "agent" &&
        other.files === "changes" &&
        stepsAfter(workflow, other.id).has(step.id)),
  );
}

// How often the work goes round. The drawing counts the first round too.
function Rounds({
  max,
  onChange,
}: {
  readonly max: number;
  readonly onChange: (max: number) => void;
}) {
  return (
    <Field label="How many rounds at most">
      <select
        value={max}
        onChange={(event) => onChange(Number(event.target.value))}
        className={fieldLook}
      >
        {limits.map((limit) => (
          <option key={limit} value={limit}>
            {`${limit + 1} rounds`}
          </option>
        ))}
      </select>
    </Field>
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
  readonly store: Changes;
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
      {loop ? <Rounds max={loop.max} onChange={(max) => set(loop.backTo, max)} /> : null}
    </div>
  );
}

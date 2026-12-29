import { type Step, stepsAfter, type Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { ClosedLine, PlainLine } from "../parts/closed-line.tsx";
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

interface LoopProps {
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: Changes;
}

const atMost = (max: number) => `at most ${max === 1 ? "once" : `${max} times`}`;

/** The line with the loop of a step: where a review sends the work back to, or who sends it here. */
export function LoopLine({
  isWrong,
  ...props
}: LoopProps & {
  readonly isWrong: boolean;
}) {
  const { step, drawing } = props;
  const { workflow, values } = drawing;
  const nameOf = (id: string) => {
    const name = workflow.steps.find((one) => one.id === id)?.name ?? "a step that is gone";
    return `“${filled(name, workflow, values)}”`;
  };
  const own = workflow.loops.find(({ from }) => from === step.id);
  if (targetsOf(workflow, step, own?.backTo).length > 0) {
    const says = own
      ? `It can send the work back to ${nameOf(own.backTo)}, ${atMost(own.max)}`
      : "None";
    return (
      <ClosedLine label="Loop" says={says} mustOpen={isWrong}>
        <LoopFields {...props} />
      </ClosedLine>
    );
  }
  const here = workflow.loops.filter(({ backTo }) => backTo === step.id);
  const says = here.map(({ from, max }) => `${nameOf(from)} can send it back, ${atMost(max)}`);
  return <PlainLine label="Loop" says={says.length === 0 ? "None" : says.join(". ")} />;
}

/**
 * A review or a check can send the work back to an earlier step that changes files. This says where
 * to, and how often at most.
 */
export function LoopFields({ step, drawing, store }: LoopProps) {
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

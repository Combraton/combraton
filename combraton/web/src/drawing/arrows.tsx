import type { Workflow } from "@combraton/drawing";
import { useId } from "react";

import { arrowPath, type Box, edgesOf, loopLanes, loopPath } from "./geometry.ts";

function Head({ id }: { readonly id: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 8 8"
      refX="6"
      refY="4"
      markerWidth="7"
      markerHeight="7"
      orient="auto-start-reverse"
    >
      <path d="M0 0 8 4 0 8z" fill="context-stroke" />
    </marker>
  );
}

// The words of an arrow stand once, just under the step that hands something on.
function Gives({
  workflow,
  boxes,
}: {
  readonly workflow: Workflow;
  readonly boxes: ReadonlyMap<string, Box>;
}) {
  const sources = new Set(edgesOf(workflow).map(({ from }) => from));
  return workflow.steps.map((step) => {
    const box = boxes.get(step.id);
    if (!box || !sources.has(step.id) || !("gives" in step) || !step.gives) return null;
    return (
      <span
        key={step.id}
        className="absolute -translate-x-1/2 rounded-full border bg-background px-2 text-2xs leading-4 whitespace-nowrap text-muted-foreground"
        style={{ left: (box.left + box.right) / 2, top: box.bottom + 6 }}
      >
        {step.gives}
      </span>
    );
  });
}

/** The arrows and loops behind the cards. The cards say the same in words to a screen reader. */
export function Arrows({
  workflow,
  boxes,
}: {
  readonly workflow: Workflow;
  readonly boxes: ReadonlyMap<string, Box>;
}) {
  const head = useId();
  const all = [...boxes.values()];
  const lanes = loopLanes(workflow);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <svg className="absolute inset-0 size-full overflow-visible" fill="none">
        <defs>
          <Head id={head} />
        </defs>
        <g className="stroke-muted-foreground/48" strokeWidth="1.5">
          {edgesOf(workflow).map(({ from, to }) => {
            const [start, end] = [boxes.get(from), boxes.get(to)];
            if (!start || !end) return null;
            const d = arrowPath(start, end, all);
            return <path key={`${from} ${to}`} d={d} markerEnd={`url(#${head})`} />;
          })}
        </g>
        <g className="stroke-muted-foreground" strokeWidth="1.5" strokeDasharray="5 4">
          {workflow.loops.map(({ from, backTo }) => {
            const [start, end] = [boxes.get(from), boxes.get(backTo)];
            if (!start || !end) return null;
            const d = loopPath(start, end, all, lanes.get(backTo) ?? 0);
            return <path key={`${from} ${backTo}`} d={d} markerEnd={`url(#${head})`} />;
          })}
        </g>
      </svg>
      <Gives workflow={workflow} boxes={boxes} />
    </div>
  );
}

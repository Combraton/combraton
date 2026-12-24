import { rowsOf, type Step, type Workflow } from "@combraton/drawing";

// One step is a small box. A question to the person is a diamond, as it stops the work.
const WIDTH = 22;
const HEIGHT = 8;
const GAP = 5;
const SIDE = 10;

function Shape({ step, x, y }: { readonly step: Step; readonly x: number; readonly y: number }) {
  if (step.kind === "question") {
    const middle = x + WIDTH / 2;
    return (
      <path
        d={`M${middle} ${y - 1}l6 5-6 5-6-5z`}
        className="fill-warning/24 stroke-warning"
        strokeWidth="1"
      />
    );
  }
  return (
    <rect
      x={x}
      y={y}
      width={WIDTH}
      height={HEIGHT}
      rx="2"
      strokeWidth="1"
      className={
        step.kind === "check"
          ? "fill-foreground/24 stroke-foreground/48"
          : "fill-background stroke-foreground/48"
      }
    />
  );
}

/** A tiny picture of a drawing's steps, so that templates can be told apart at a glance. */
export function StepsPicture({ workflow }: { readonly workflow: Workflow }) {
  const rows = rowsOf(workflow);
  const widest = Math.max(1, ...rows.map((ids) => ids.length));
  const width = widest * (WIDTH + GAP) + SIDE * 2;
  const height = rows.length * (HEIGHT + GAP) + GAP;
  const places = new Map<string, { x: number; y: number }>();
  rows.forEach((ids, row) => {
    const start = (width - ids.length * (WIDTH + GAP) + GAP) / 2;
    ids.forEach((id, column) =>
      places.set(id, { x: start + column * (WIDTH + GAP), y: GAP + row * (HEIGHT + GAP) }),
    );
  });
  const arrows = workflow.steps.flatMap((step) =>
    step.after.flatMap((from) => {
      const [a, b] = [places.get(from), places.get(step.id)];
      return a && b ? [`M${a.x + WIDTH / 2} ${a.y + HEIGHT}L${b.x + WIDTH / 2} ${b.y}`] : [];
    }),
  );
  const loops = workflow.loops.flatMap((loop) => {
    const [a, b] = [places.get(loop.from), places.get(loop.backTo)];
    if (!a || !b) return [];
    const right = Math.max(a.x, b.x) + WIDTH;
    return [
      `M${a.x + WIDTH} ${a.y + 4}C${right + SIDE} ${a.y} ${right + SIDE} ${b.y + 8} ${b.x + WIDTH} ${b.y + 4}`,
    ];
  });
  return (
    <svg aria-hidden viewBox={`0 0 ${width} ${height}`} className="h-16 w-full" fill="none">
      <path d={arrows.join("")} className="stroke-foreground/32" strokeWidth="1" />
      <path d={loops.join("")} className="stroke-foreground/48" strokeDasharray="2 2" />
      {workflow.steps.map((step) => {
        const place = places.get(step.id);
        return place ? <Shape key={step.id} step={step} {...place} /> : null;
      })}
    </svg>
  );
}

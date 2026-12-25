import { rowsOf, type Step, type Workflow } from "@combraton/drawing";

// One step is a small box, a command a grey diamond, and a question to the person an amber circle.
const WIDTH = 32;
const HEIGHT = 13;
const COLUMN = 46;
const SIDE = 26;

interface Place {
  readonly x: number;
  readonly y: number;
}

function Shape({ step, x, y }: { readonly step: Step } & Place) {
  if (step.kind === "question") {
    return (
      <>
        {/* The first one hides the end of the line that leads here. */}
        <circle cx={x} cy={y} r="7" className="fill-card" />
        <circle cx={x} cy={y} r="7" className="fill-warning/24 stroke-warning" />
      </>
    );
  }
  if (step.kind === "check") {
    return <path d={`M${x} ${y - 8}l9 8-9 8-9-8z`} className="fill-muted stroke-line-loud" />;
  }
  return (
    <rect
      x={x - WIDTH / 2}
      y={y - HEIGHT / 2}
      width={WIDTH}
      height={HEIGHT}
      rx="5"
      className="fill-card stroke-line-loud"
    />
  );
}

// The middle of every step. A long drawing stands closer together, as it is made smaller anyway.
function placesOf(rows: readonly (readonly string[])[], width: number) {
  const step = rows.length > 4 ? 17 : 22;
  const places = new Map<string, Place>();
  rows.forEach((ids, row) =>
    ids.forEach((id, column) =>
      places.set(id, {
        x: width / 2 + (column - (ids.length - 1) / 2) * COLUMN,
        y: 10 + row * step,
      }),
    ),
  );
  return { places, height: 20 + (rows.length - 1) * step };
}

const arrow = (a: Place, b: Place) => {
  const middle = (a.y + b.y) / 2;
  return `M${a.x} ${a.y}C${a.x} ${middle} ${b.x} ${middle} ${b.x} ${b.y}`;
};

// A loop starts at the right edge of its step: a command is narrower than an agent.
const edge = (step: Step | undefined) => (step?.kind === "check" ? 10 : WIDTH / 2 + 1);

const loopBack = (a: Place, b: Place, start: number, end: number) => {
  const [from, to] = [a.x + start, b.x + end];
  const right = Math.max(from, to) + 17;
  return `M${from} ${a.y}C${right} ${a.y} ${right} ${b.y} ${to} ${b.y}`;
};

/** A tiny picture of a drawing's steps, so that templates can be told apart at a glance. */
export function StepsPicture({ workflow }: { readonly workflow: Workflow }) {
  const rows = rowsOf(workflow);
  const width = Math.max(1, ...rows.map((ids) => ids.length)) * COLUMN + SIDE * 2;
  const { places, height } = placesOf(rows, width);
  const arrows = workflow.steps.flatMap((step) =>
    step.after.map((from) => {
      const [a, b] = [places.get(from), places.get(step.id)];
      return a && b ? arrow(a, b) : "";
    }),
  );
  const edgeOf = (id: string) => edge(workflow.steps.find((step) => step.id === id));
  const loops = workflow.loops.map(({ from, backTo }) => {
    const [a, b] = [places.get(from), places.get(backTo)];
    return a && b ? loopBack(a, b, edgeOf(from), edgeOf(backTo)) : "";
  });
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="m-auto max-h-full max-w-full"
      fill="none"
      strokeWidth="1.5"
    >
      <path d={arrows.join("")} className="stroke-line-loud" />
      <path d={loops.join("")} className="stroke-loop" strokeDasharray="3 3" />
      {workflow.steps.map((step) => {
        const place = places.get(step.id);
        return place ? <Shape key={step.id} step={step} {...place} /> : null;
      })}
    </svg>
  );
}

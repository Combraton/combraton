import type { Step, Workflow } from "@combraton/drawing";

import { columnsOf } from "../drawing/places.ts";
import type { DrawnSmall, SmallStep } from "../project/drawn-small.ts";

// One step is a small box, and a command a diamond.
const WIDTH = 32;
const HEIGHT = 13;
const COLUMN = 46;

interface Place {
  readonly x: number;
  readonly y: number;
}

const colours: Readonly<Record<NonNullable<SmallStep["tone"]>, string>> = {
  done: "fill-muted stroke-muted-foreground",
  working: "fill-info/16 stroke-info",
  needsYou: "fill-warning stroke-warning",
  failed: "fill-error stroke-error",
  proved: "fill-success/24 stroke-success",
};

interface ShapeProps extends Place {
  readonly kind: Step["kind"];
  readonly tone: SmallStep["tone"];
  /** A question to the person is a circle where the picture has no colours that say who is asked. */
  readonly round: boolean;
}

function Shape({ kind, tone, round, x, y }: ShapeProps) {
  const colour = tone === null ? null : colours[tone];
  if (kind === "question" && round) {
    return (
      <>
        {/* The first one hides the end of the line that leads here. */}
        <circle cx={x} cy={y} r="7" className="fill-card" />
        <circle cx={x} cy={y} r="7" className="fill-warning/24 stroke-warning" />
      </>
    );
  }
  const isCheck = kind === "check";
  const path = isCheck
    ? `M${x} ${y - 8}l9 8-9 8-9-8z`
    : `M${x - WIDTH / 2 + 5} ${y - HEIGHT / 2}h${WIDTH - 10}a5 5 0 0 1 5 5v${HEIGHT - 10}a5 5 0 0 1-5 5h${10 - WIDTH}a5 5 0 0 1-5-5v${10 - HEIGHT}a5 5 0 0 1 5-5z`;
  return (
    <>
      <path d={path} className={`${isCheck ? "fill-muted" : "fill-card"} stroke-line-loud`} />
      {colour === null ? null : <path d={path} className={colour} />}
    </>
  );
}

// The middle of every step, where the large drawing has it too. A long one stands closer together,
// as it is made smaller anyway.
function placesOf({ steps, loops }: DrawnSmall) {
  const { rows, columns } = columnsOf({ steps, loops });
  const height = rows.length > 4 ? 17 : 22;
  const all = [0, ...columns.values()];
  const [left, right] = [Math.min(...all), Math.max(...all)];
  // Room for the loops at the right, and as much at the left, so that the steps are in the middle.
  const side = WIDTH / 2 + (loops.length > 0 ? 18 : 2);
  const places = new Map<string, Place>();
  rows.forEach((ids, row) =>
    ids.forEach((id) =>
      places.set(id, {
        x: side + ((columns.get(id) ?? 0) - left) * COLUMN,
        y: 10 + row * height,
      }),
    ),
  );
  return {
    places,
    width: (right - left) * COLUMN + side * 2,
    height: 20 + Math.max(0, rows.length - 1) * height,
  };
}

const arrow = (a: Place, b: Place) => {
  const middle = (a.y + b.y) / 2;
  return `M${a.x} ${a.y}C${a.x} ${middle} ${b.x} ${middle} ${b.x} ${b.y}`;
};

const loopBack = (a: Place, b: Place, start: number, end: number) => {
  const [from, to] = [a.x + start, b.x + end];
  const right = Math.max(from, to) + 17;
  return `M${from} ${a.y}C${right} ${a.y} ${right} ${b.y} ${to} ${b.y}`;
};

/** A very small picture of a drawing, made from the same places as the large one. */
export function SmallPicture({
  drawing,
  round = false,
}: {
  readonly drawing: DrawnSmall;
  readonly round?: boolean;
}) {
  const { steps, loops } = drawing;
  const { places, width, height } = placesOf(drawing);
  const arrows = steps.flatMap(({ id, after }) =>
    after.map((from) => {
      const [a, b] = [places.get(from), places.get(id)];
      return a && b ? arrow(a, b) : "";
    }),
  );
  // A loop starts at the right edge of its step: a command is narrower than an agent.
  const edgeOf = (id: string) =>
    steps.find((step) => step.id === id)?.kind === "check" ? 10 : WIDTH / 2 + 1;
  const back = loops.map(({ from, backTo }) => {
    const [a, b] = [places.get(from), places.get(backTo)];
    return a && b ? loopBack(a, b, edgeOf(from), edgeOf(backTo)) : "";
  });
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      // As large as the words beside it, whatever size the person reads at.
      width={`${width / 16}rem`}
      height={`${height / 16}rem`}
      className="m-auto max-h-full max-w-full"
      fill="none"
      strokeWidth="1.5"
    >
      <path d={arrows.join("")} className="stroke-line-loud" />
      <path d={back.join("")} className="stroke-loop" strokeDasharray="3 3" />
      {steps.map(({ id, kind, tone }) => {
        const place = places.get(id);
        return place ? <Shape key={id} {...{ kind, tone, round }} {...place} /> : null;
      })}
    </svg>
  );
}

/** A tiny picture of a drawing's steps, so that templates can be told apart at a glance. */
export function StepsPicture({ workflow }: { readonly workflow: Workflow }) {
  const steps = workflow.steps.map(({ id, kind, after }) => ({ id, kind, after, tone: null }));
  return <SmallPicture drawing={{ steps, loops: workflow.loops }} round />;
}

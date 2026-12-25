import type { RunView } from "@combraton/drawing/views";

import type { Edge, Line } from "./geometry.ts";
import type { Layout } from "./places.ts";
import { loopNow } from "./words.ts";

type Way = "plain" | "ahead" | "handed" | "flowing";

const looks: Readonly<Record<Way, string>> = {
  plain: "stroke-line-loud",
  ahead: "stroke-line-strong [stroke-dasharray:2_7]",
  handed: "stroke-line-loud",
  flowing: "stroke-info [stroke-dasharray:8_6] motion-safe:animate-flow",
};

// Whether the result of a step has gone to the next one, and is being worked with now.
function wayOf({ from, to }: Edge, run: RunView | null): Way {
  if (run === null) return "plain";
  const stateOf = (id: string) => run.steps.find((step) => step.stepId === id)?.state ?? "waiting";
  if (stateOf(from) !== "done" || stateOf(to) === "waiting") return "ahead";
  return stateOf(to) === "working" ? "flowing" : "handed";
}

function Arrow({
  line: { path, head },
  way,
}: {
  readonly line: Line;
  readonly way: ReturnType<typeof wayOf>;
}) {
  return (
    <g data-way={way} strokeWidth="2" className={looks[way]}>
      <path d={path} />
      {head ? <path d={head} strokeLinejoin="round" className="[stroke-dasharray:none]" /> : null}
    </g>
  );
}

/**
 * The arrows and loops behind the cards, and what each step hands on. The cards and the words of
 * the loops say the same to a screen reader.
 */
export function Lines({ layout, run }: { readonly layout: Layout; readonly run: RunView | null }) {
  const { arrows, handed, loops, frames } = layout;
  const gone = (id: string) =>
    arrows.some((edge) => edge.from === id && ["handed", "flowing"].includes(wayOf(edge, run)));
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {frames.map(({ backTo, box: { left, top, right, bottom } }) => (
        <div
          key={backTo}
          className="absolute rounded-[18px] border-[1.5px] border-dashed border-line-strong"
          style={{ left, top, width: right - left, height: bottom - top }}
        />
      ))}
      <svg
        className="absolute inset-0 size-full overflow-visible"
        fill="none"
        strokeLinecap="round"
      >
        {arrows.map((edge) => (
          <Arrow key={`${edge.from} ${edge.to}`} line={edge} way={wayOf(edge, run)} />
        ))}
        {loops.map(({ loop, path, head }) => (
          <g
            key={`${loop.from} ${loop.backTo}`}
            className="stroke-loop"
            strokeWidth={(loopNow(run, loop)?.round ?? 1) > 1 ? "2.6" : "2"}
          >
            <path d={path} strokeDasharray="5 5" />
            <path d={head} strokeLinejoin="round" />
          </g>
        ))}
      </svg>
      {handed.map(({ from, words, at: { x, y } }) => (
        <span
          key={from}
          className={`absolute max-w-60 -translate-1/2 truncate rounded-full border px-[9px] py-px text-[0.8125rem] leading-5 ${gone(from) ? "border-line-strong bg-card text-soft" : "bg-ground text-muted-foreground"}`}
          style={{ left: x, top: y }}
        >
          {words}
        </span>
      ))}
    </div>
  );
}

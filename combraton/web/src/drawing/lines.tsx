import { type Edge, middle } from "./geometry.ts";
import type { Layout } from "./places.ts";
import type { Whose } from "./two-paths.ts";
import { loopNow, type Progress } from "./words.ts";

type Way = "plain" | "ahead" | "handed" | "flowing";

const looks: Readonly<Record<Way, string>> = {
  plain: "",
  ahead: "[stroke-dasharray:2_7]",
  handed: "",
  flowing: "[stroke-dasharray:8_6] motion-safe:animate-flow",
};

const colours: Readonly<Record<Way, string>> = {
  plain: "stroke-line-loud",
  ahead: "stroke-line-strong",
  handed: "stroke-line-loud",
  flowing: "stroke-info",
};

// Beside a new path the first one is pale, and the new one has the colour of the app.
function lineLook(way: Way, whose: Whose): string {
  const colour = whose === "second" ? "stroke-primary" : colours[way];
  return `${looks[way]} ${colour} ${whose === "first" ? "opacity-55" : ""}`;
}

// Whether the result of a step has gone to the next one, and is being worked with now.
function wayOf({ from, to }: Edge, run: Progress | null): Way {
  if (run === null) return "plain";
  const stateOf = (id: string) => run.steps.find((step) => step.stepId === id)?.state ?? "waiting";
  if (stateOf(from) !== "done" || stateOf(to) === "waiting") return "ahead";
  return stateOf(to) === "working" ? "flowing" : "handed";
}

interface LinesProps {
  readonly layout: Layout;
  readonly run: Progress | null;
  /** On a drawing of two paths: whose card this is. */
  readonly whoseOf?: (id: string) => Whose;
  /** The card with the plus below it. What it hands on stands beside that. */
  readonly plusAt?: string | null;
}

const pill = "absolute truncate rounded-full border px-[9px] py-px text-[0.8125rem] leading-5";

// In the middle of its place, or right of the plus, where it ends with the card.
function pillAt({ from, at }: Layout["handed"][number], { layout, plusAt }: LinesProps) {
  const card = from === plusAt ? layout.cards.get(from) : undefined;
  if (!card) return { className: "max-w-60 -translate-1/2", style: { left: at.x, top: at.y } };
  const [left, top] = [`calc(${middle(card)}px + 1.375rem)`, `calc(${card.bottom}px + 0.9375rem)`];
  return { className: "max-w-29 -translate-y-1/2", style: { left, top } };
}

function ArrowsAndLoops({ layout: { arrows, loops }, run, whoseOf = () => "both" }: LinesProps) {
  return (
    <svg className="absolute inset-0 size-full overflow-visible" fill="none" strokeLinecap="round">
      {arrows.map((edge) => (
        <g
          key={`${edge.from} ${edge.to}`}
          data-way={wayOf(edge, run)}
          strokeWidth="2"
          className={lineLook(wayOf(edge, run), whoseOf(edge.to))}
        >
          <path d={edge.path} />
          {edge.head ? (
            <path d={edge.head} strokeLinejoin="round" className="[stroke-dasharray:none]" />
          ) : null}
        </g>
      ))}
      {loops.map(({ loop, path, head }) => (
        <g
          key={`${loop.from} ${loop.backTo}`}
          className={`stroke-loop ${whoseOf(loop.from) === "first" ? "opacity-55" : ""}`}
          strokeWidth={(loopNow(run, loop)?.round ?? 1) > 1 ? "2.6" : "2"}
        >
          <path d={path} strokeDasharray="5 5" />
          <path d={head} strokeLinejoin="round" />
        </g>
      ))}
    </svg>
  );
}

/**
 * The arrows and loops behind the cards, and what each step hands on. The cards and the words of
 * the loops say the same to a screen reader.
 */
export function Lines(props: LinesProps) {
  const { layout, run } = props;
  const { arrows, handed, frames } = layout;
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
      <ArrowsAndLoops {...props} />
      {handed.map((one) => {
        const { className, style } = pillAt(one, props);
        return (
          <span
            key={one.from}
            className={`${pill} ${className} ${gone(one.from) ? "border-line-strong bg-card text-soft" : "bg-ground text-muted-foreground"}`}
            style={style}
          >
            {one.words}
          </span>
        );
      })}
    </div>
  );
}

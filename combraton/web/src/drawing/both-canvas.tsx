import type { RunView } from "@combraton/drawing/views";
import { type ReactNode, useRef } from "react";

import { useAppliedSigns } from "../mending/applied-signs.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { Cards } from "./card-list.tsx";
import type { CardModel } from "./cards.ts";
import { Ground, useOpenInSight } from "./ground.tsx";
import { Lines } from "./lines.tsx";
import { type BothPaths, keyedCards, type PathCard, pathSays } from "./path-cards.ts";
import type { Covered } from "./stage.tsx";
import { type PathsLayout, pathsLayout } from "./paths-layout.ts";
import { cardKey, drawnPaths, type Whose } from "./two-paths.ts";
import { useViewKeys } from "./use-drawing-keys.ts";
import { useHeights } from "./use-heights.ts";
import { useRoving } from "./use-roving.ts";
import { useView } from "./use-view.ts";
import { loopNow, loopWords } from "./words.ts";

interface BothCanvasProps {
  readonly both: BothPaths;
  readonly goal: string;
  readonly covered: Covered;
  /** The key of the card whose panel is open. */
  readonly openKey: string | null;
  readonly onOpen: (run: RunView, stepId: string) => void;
  readonly answers: (run: RunView, card: CardModel) => ReactNode;
}

// Where to look when the drawing does not fit: at the open card, or at the one that stands out.
function cardToShow({ both, openKey }: BothCanvasProps, { cards }: PathsLayout) {
  const loud = both.cards.filter(({ card }) => card.loud);
  const asks = loud.find(({ card }) => card.loud === "needsYou") ?? loud[0];
  return cards.get(openKey ?? asks?.key ?? "") ?? null;
}

// What was changed on each path, by the keys of its cards.
function useSigns({ cards }: BothPaths) {
  const signsOf = useAppliedSigns();
  return new Map(
    cards.flatMap(({ key, run, card }) => {
      const sign = signsOf(run).get(card.step.id);
      return sign ? [[key, sign] as const] : [];
    }),
  );
}

/** Two paths of one piece of work on one ground: what they share on top, and each path below it. */
export function BothCanvas(props: BothCanvasProps) {
  const { both, goal, covered, openKey, onOpen, answers } = props;
  const { runs, shared, workflow, progress } = both;
  const ground = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const { heights, text } = useHeights(root, both.cards.map(({ key }) => key).join(" "));
  const drawings = { first: runs.first.workflow, second: runs.second.workflow };
  const layout = pathsLayout(drawings, shared, heights, text);
  const asked = new Map(
    both.cards.map(({ key, card }) => [key, card.requests.map((one) => one.requestId).join(" ")]),
  );
  const follow = cardToShow(props, layout);
  const seen = useView(ground, { drawing: layout, covered, text, follow, asked });
  const roving = useRoving(root, layout, {
    first: both.cards.find(({ card }) => card.loud)?.key ?? layout.order[0],
    openId: openKey,
    heirOf: (key) => cardKey("second", key),
  });
  useViewKeys(seen, roving);
  useOpenInSight(root, openKey, seen.screen.width);
  const byKey = new Map(both.cards.map((one) => [one.key, one]));
  const whoseOf = (key: string): Whose => byKey.get(key)?.whose ?? "both";
  const withCard = <Value,>(key: string, then: (one: PathCard) => Value) => {
    const one = byKey.get(key);
    return one ? then(one) : null;
  };
  const cards = keyedCards(both);
  const signs = useSigns(both);
  return (
    <Ground {...{ ground, root, layout, text, seen, covered, cards }} counts="card">
      <Lines layout={layout} run={progress} whoseOf={whoseOf} />
      <Heads layout={layout} goal={goal} says={pathSays(runs)} />
      <SaidLoops both={both} whoseOf={whoseOf} />
      <Cards
        workflow={workflow}
        run={progress}
        cards={cards}
        layout={layout}
        roving={roving}
        whoseOf={whoseOf}
        signs={signs}
        openId={openKey}
        onOpen={(key) => withCard(key, ({ run, card }) => onOpen(run, card.step.id))}
        answers={({ step }) => withCard(step.id, ({ run, card }) => answers(run, card))}
      />
    </Ground>
  );
}

// The names of the paths over their cards, and the goal where the two part before any step.
function Heads({
  layout: { heads, asked },
  goal,
  says,
}: {
  readonly layout: PathsLayout;
  readonly goal: string;
  readonly says: ReturnType<typeof pathSays>;
}) {
  // With very large text they take two lines, and never stand on each other.
  const maxWidth = heads.second.x - heads.first.x - 12;
  return (
    <>
      {asked ? (
        <div
          className="absolute flex flex-col justify-center rounded-[14px] bg-muted px-3.5 text-sm leading-[1.4]"
          style={{
            left: asked.left,
            top: asked.top,
            width: asked.right - asked.left,
            height: asked.bottom - asked.top,
          }}
        >
          <b className="text-[0.8125rem] font-semibold text-muted-foreground">You asked</b>
          <WholeName name={goal}>
            <span className="line-clamp-2 wrap-anywhere">{goal}</span>
          </WholeName>
        </div>
      ) : null}
      {(["first", "second"] as const).map((path) => (
        <p
          key={path}
          style={{ left: heads[path].x, top: heads[path].y, maxWidth }}
          className="absolute flex w-max -translate-1/2 flex-wrap justify-center gap-x-2 rounded-full bg-ground px-2.5 py-0.5 text-[0.8125rem] whitespace-nowrap text-muted-foreground"
        >
          <b className={path === "second" ? "text-primary" : "text-foreground"}>
            {drawnPaths[path]}
          </b>
          {says[path]}
        </p>
      ))}
    </>
  );
}

// There is no room for the words of the loops here, but a screen reader hears them all the same.
function SaidLoops({
  both: { workflow, progress },
  whoseOf,
}: {
  readonly both: BothPaths;
  readonly whoseOf: (key: string) => Whose;
}) {
  return (
    <ul aria-label="Loops" className="sr-only">
      {workflow.loops.map((loop) => {
        const from = workflow.steps.find((step) => step.id === loop.from);
        const { why, round } = loopWords(from, loop, loopNow(progress, loop));
        return (
          <li key={`${loop.from} ${loop.backTo}`}>
            {`${drawnPaths[whoseOf(loop.from)]}. ${from?.name ?? ""}. ${why} ${round}`}
          </li>
        );
      })}
    </ul>
  );
}

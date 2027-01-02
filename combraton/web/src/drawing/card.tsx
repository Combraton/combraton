import { showCommand, type StepChange } from "@combraton/drawing";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { type CardSign, ChangeSign } from "../mending/change-sign.tsx";
import { answering } from "../needs-you/answer-key.ts";
import { CommandText } from "../parts/command-text.tsx";
import { useLost } from "../parts/lost.ts";
import { stepDot, type Tone } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { useNow } from "../parts/use-now.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { duration, tookBetween } from "../step/times.ts";
import { type CardModel, onlyReads } from "./cards.ts";
import { type Box, cardWidth } from "./geometry.ts";
import { isSmall, type Whose } from "./two-paths.ts";
import type { CardMark } from "./use-hands.ts";

// The card that stands out has a coloured edge, and a halo where it waits for the person.
const loud: Readonly<Record<Tone, string>> = {
  needsYou: "border-warning ring-4 ring-warning/10",
  failed: "border-error ring-4 ring-error/8",
  working: "border-info",
  quiet: "",
  stopped: "",
  proved: "",
};

const lines: Readonly<Record<Tone, string>> = {
  needsYou: "font-semibold text-warning-foreground",
  failed: "font-semibold text-error-foreground",
  working: "text-soft",
  quiet: "text-soft",
  stopped: "text-soft",
  proved: "text-success-foreground",
};

const clamps: Readonly<Record<Tone, string>> = {
  needsYou: "line-clamp-4",
  failed: "line-clamp-4",
  working: "line-clamp-2",
  quiet: "line-clamp-2",
  stopped: "line-clamp-2",
  proved: "line-clamp-2",
};

// On the grey cards of the first path. The green is darker there, so that it can be read.
const paleLines: Readonly<Record<Tone, string>> = {
  ...lines,
  working: "",
  quiet: "",
  stopped: "",
  proved: "text-[color-mix(in_srgb,var(--color-success-foreground)_85%,var(--color-foreground))]",
};

function Dot({ card }: { readonly card: CardModel }) {
  const tone = card.state?.tone ?? null;
  // It beats only while the page hears from the step.
  const beats = useLost() === null && tone === "working" ? "motion-safe:animate-status-pulse" : "";
  return (
    <span data-dot className={`ms-auto mt-1.5 size-[9px] shrink-0 ${stepDot(tone)} ${beats}`} />
  );
}

function Took({ times }: { readonly times: NonNullable<CardModel["times"]> }) {
  const now = useNow(times.endedAt === null);
  const took = tookBetween(times.startedAt, times.endedAt ?? now);
  return took === null ? null : <span>{duration(took)}</span>;
}

function Besides({ children }: { readonly children: string }) {
  return (
    <span className="flex gap-x-2">
      <span aria-hidden>·</span>
      {children}
    </span>
  );
}

function Who({ card }: { readonly card: CardModel }) {
  const { step, who, times, during, files } = card;
  // Beside its time or its state there is no room for more. That it only reads stands in its panel too.
  const isPlain = during === null && !times?.startedAt;
  if (step.kind === "check") return null;
  return (
    <span className="flex flex-wrap gap-x-2 text-muted-foreground *:whitespace-nowrap">
      <span>{step.kind === "question" ? "Question to you" : who}</span>
      {isPlain && onlyReads(card) ? <Besides>only reads</Besides> : null}
      {during === null ? null : <Besides>{during.toLowerCase()}</Besides>}
      {times === null ? null : <Took times={times} />}
      {files === null ? null : <span>{files}</span>}
    </span>
  );
}

// A small card with a result needs no word for these. That it is at work, or was taken over, it says.
const plainEnds = ["Finished", "Answered"];

// The model and the effort of a step that has not started, on one line. A longer name shows whole under
// the pointer, which the line takes from the button of the card behind it, and so it opens the card too.
const Uses = ({ words, onOpen }: { readonly words: string; readonly onOpen: () => void }) => (
  <WholeName name={words}>
    <span
      onClick={onOpen}
      className="pointer-events-auto line-clamp-1 cursor-pointer break-all text-soft"
    >
      {words}
    </span>
  </WholeName>
);

// How many letters of a command a line of a card has. A card is as wide as its letters are large.
const lettersInLine = 26;

// A small card has only its state or its result, on one line.
function Words({ card, whose, onOpen }: Pick<CardProps, "card" | "whose" | "onOpen">) {
  const { state, during, command, showsCommand, says, uses, requests, warning, step } = card;
  // The check of a draft shows its command, and its state only when there is something to say.
  const quiet = showsCommand && state === null;
  const small = isSmall(card, whose);
  const tone = state?.tone ?? "quiet";
  const pale = small && whose === "first";
  const look = pale ? paleLines[tone] : lines[tone];
  // What an agent does now changes each second. The card must not grow and shrink with it.
  const isNow = tone === "working" && during === null;
  return (
    <span
      className={`flex min-w-0 flex-col text-[0.8125rem] leading-[1.35] ${small ? "pt-px" : "ps-7.5"}`}
    >
      {small ? null : <Who card={card} />}
      {quiet ? null : uses !== null ? (
        <Uses words={uses} onOpen={onOpen} />
      ) : (
        <span className={`wrap-anywhere ${small || isNow ? "line-clamp-1" : clamps[tone]} ${look}`}>
          {small && during !== null && !plainEnds.includes(during) ? `${during}. ${says}` : says}
        </span>
      )}
      {command === null || command.trim() === "" || !showsCommand ? null : (
        // Without a command the card says so already. A command gets one line more, and the drawing shows whole what is cut all the same.
        <span
          data-command-line={step.id}
          className={`line-clamp-3 font-mono wrap-anywhere ${pale ? "" : "text-soft"}`}
        >
          <CommandText lineHas={lettersInLine}>{command}</CommandText>
        </span>
      )}
      {/* What the person is asked is never cut. */}
      {requests.length === 1 && card.line !== "" ? (
        <span className="mt-1 whitespace-pre-line wrap-anywhere text-foreground">
          {showCommand(card.line)}
        </span>
      ) : null}
      {warning ? (
        <span className="mt-1 flex gap-1.5 text-xs leading-4 wrap-anywhere">
          <TriangleAlertIcon className="size-3.5 shrink-0 text-warning" />
          {warning}
        </span>
      ) : null}
    </span>
  );
}

// While something is dragged: the card itself, those it could go to, and the one it would go to now.
const marks: Readonly<Record<CardMark, string>> = {
  dragged: "z-10 border-primary shadow-raised *:cursor-grabbing",
  can: "border-primary/60 has-[>button:hover]:border-primary has-[>button:hover]:border-solid",
  aimed: "border-primary border-solid ring-3 ring-primary/25",
};

// What a proposal would do with it. Nothing of that has happened, so what is new has no whole edge.
const signed: Readonly<Record<StepChange, string>> = {
  added: "border-dashed border-foreground",
  changed: "border-foreground",
  removed: "border-dashed border-line-loud *:opacity-60 [&_[data-name]]:line-through",
};

type Edge = Pick<CardProps, "card" | "draft" | "open" | "mark" | "sign">;

// Dashed while it is only a plan. A card that is open has the colour of the app.
function edgeOf({ card, draft, open, mark, sign }: Edge) {
  if (sign && sign.look !== "done") return signed[sign.look];
  if (mark) return `${draft ? "border-dashed" : ""} ${marks[mark]}`;
  if (open) return "border-primary ring-3 ring-primary/8";
  if (card.loud) return loud[card.loud];
  return draft
    ? "border-dashed border-line-loud"
    : "border-border has-[>button:hover]:border-line-loud";
}

// What waits for the person, or failed, lies over a card that they moved, and that one over the rest.
const layerOf = ({ card: { loud: tone }, isMoved }: Pick<CardProps, "card" | "isMoved">) =>
  tone === "needsYou" || tone === "failed" ? "z-2" : isMoved ? "z-1" : "";

interface CardProps {
  readonly card: CardModel;
  readonly place: Box;
  /** On a drawing of two paths: whose card it is. */
  readonly whose?: Whose | undefined;
  /** What a proposal would do with this step, or has done. */
  readonly sign?: CardSign | undefined;
  /** What a screen reader says for it. */
  readonly label: string;
  /** Nothing of the drawing has run. */
  readonly draft: boolean;
  /** Its side panel is open. */
  readonly open: boolean;
  /** Tab reaches one card of a drawing, and the arrow keys reach the others. */
  readonly tabbable: boolean;
  readonly onOpen: () => void;
  readonly onFocus: () => void;
  readonly mark?: CardMark | undefined;
  /** The person has put it somewhere else, so it lies over the cards that stand in their rows. */
  readonly isMoved?: boolean;
  /** The handle below the card, where the drawing can be changed. */
  readonly port?: ReactNode;
  readonly children?: ReactNode;
}

const shapes = {
  check: "min-h-14 rounded-lg bg-background text-card-foreground shadow-card",
  other: "min-h-[74px] rounded-[14px] bg-card text-card-foreground shadow-card",
} as const;

// The first path is quiet beside a new one.
function shapeOf({ card, whose }: CardProps): string {
  const corners = card.step.kind === "check" ? "rounded-lg" : "rounded-[14px]";
  if (!isSmall(card, whose)) return card.step.kind === "check" ? shapes.check : shapes.other;
  if (whose === "first") return `min-h-14 bg-muted text-muted-foreground ${corners}`;
  const ground = card.step.kind === "check" ? "bg-background" : "bg-card";
  return `min-h-14 text-card-foreground shadow-card ${ground} ${corners}`;
}

/** One step on the drawing. The whole card is one button, and answers can stand inside it. */
export function Card(props: CardProps) {
  const { card, place, whose, sign, open, port, children } = props;
  const small = isSmall(card, whose);
  const width = whose ? place.right - place.left : `${cardWidth / 16}rem`;
  return (
    <div
      data-step={card.step.id}
      data-loud={card.loud ?? undefined}
      data-path={whose}
      data-open={open || undefined}
      {...answering("card")}
      style={{ left: place.left, top: place.top, width }}
      className={`group/card absolute flex ${layerOf(props)} flex-col justify-center border-[1.5px] transition-[border-color] ${shapeOf(props)} ${edgeOf(props)}`}
    >
      <OpenButton {...props} />
      <div
        aria-hidden
        className={`pointer-events-none relative py-1.5 ${small ? "px-2.5" : "px-3"}`}
      >
        <span className="flex items-start gap-2">
          <StepMark agent={card.agent} kind={card.step.kind} />
          <span
            data-name
            className={`min-w-0 pt-px leading-5 font-bold tracking-[-0.01em] wrap-anywhere ${small ? "text-[0.8125rem]" : "text-sm"}`}
          >
            {card.step.name}
          </span>
          <Dot card={card} />
        </span>
        <Words card={card} whose={whose} onOpen={props.onOpen} />
      </div>
      {children ? (
        <div className="relative flex flex-col gap-3 px-3 pb-2.5 select-text">{children}</div>
      ) : null}
      {port}
      {sign ? (
        // On the edge of the card, with the ground of the card behind it. Its button says it aloud.
        <span
          aria-hidden
          className="pointer-events-none absolute -top-2.5 right-3 flex rounded-full bg-card opacity-100!"
        >
          <ChangeSign {...sign} />
        </span>
      ) : null}
    </div>
  );
}

function OpenButton({ label, open, tabbable, onOpen, onFocus }: CardProps) {
  return (
    <button
      type="button"
      data-after-answer
      aria-label={label}
      aria-expanded={open}
      tabIndex={tabbable ? 0 : -1}
      onClick={onOpen}
      onFocus={onFocus}
      className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
    />
  );
}

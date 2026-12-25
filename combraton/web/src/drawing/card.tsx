import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { answering } from "../needs-you/answer-key.ts";
import type { Tone } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { useNow } from "../parts/use-now.ts";
import { duration } from "../step/times.ts";
import { type CardModel, onlyReads } from "./cards.ts";
import { type Box, cardWidth } from "./geometry.ts";
import type { CardMark } from "./use-hands.ts";

// The card that stands out has a coloured edge, and a halo where it waits for the person.
const loud: Readonly<Record<Tone, string>> = {
  needsYou: "border-warning ring-4 ring-warning/10",
  failed: "border-error ring-4 ring-error/8",
  working: "border-info",
  quiet: "",
  proved: "",
};

const lines: Readonly<Record<Tone, string>> = {
  needsYou: "line-clamp-4 font-semibold text-warning-foreground",
  failed: "line-clamp-4 font-semibold text-error-foreground",
  working: "line-clamp-2 text-soft",
  quiet: "line-clamp-2 text-soft",
  proved: "line-clamp-2 text-success-foreground",
};

const dots: Readonly<Record<Tone, string>> = {
  needsYou: "bg-warning",
  failed: "bg-error",
  working: "bg-info motion-safe:animate-status-pulse",
  quiet: "border-2 border-line-loud",
  proved: "bg-success",
};

// Filled and grey before it has begun, an empty ring once it is over with nothing proved.
function Dot({ card }: { readonly card: CardModel }) {
  const look = card.state === null ? "bg-line-strong" : dots[card.state.tone];
  return <span className={`ms-auto mt-1.5 size-[9px] shrink-0 rounded-full ${look}`} />;
}

function Took({ times }: { readonly times: NonNullable<CardModel["times"]> }) {
  const now = useNow(times.endedAt === null);
  if (times.startedAt === null) return null;
  const end = times.endedAt === null ? now : Date.parse(times.endedAt);
  return <span>{duration(Math.max(0, end - Date.parse(times.startedAt)))}</span>;
}

function Who({ card }: { readonly card: CardModel }) {
  const { step, who, times, during } = card;
  if (step.kind === "check") return null;
  return (
    <span className="flex flex-wrap gap-x-2 text-muted-foreground *:whitespace-nowrap">
      <span>{step.kind === "question" ? "Question to you" : who}</span>
      {onlyReads(card) ? <span>· only reads</span> : null}
      {during === null ? null : <span>· {during.toLowerCase()}</span>}
      {times === null ? null : <Took times={times} />}
    </span>
  );
}

function Words({ card }: { readonly card: CardModel }) {
  const { state, command, says, requests, warning, step } = card;
  // A check that has not run shows its command, and its state only when there is something to say.
  const quiet = command !== null && state === null;
  return (
    <span className="flex min-w-0 flex-col ps-7.5 text-[0.8125rem] leading-[1.35]">
      <Who card={card} />
      {quiet ? null : (
        <span className={`wrap-anywhere ${lines[state?.tone ?? "quiet"]}`}>{says}</span>
      )}
      {command === null ? null : (
        // A command gets one line more, and the drawing shows whole what is cut all the same.
        <span
          data-command-line={step.id}
          className="line-clamp-3 font-mono wrap-anywhere text-soft"
        >
          {command.trim() === "" ? "No command yet" : command}
        </span>
      )}
      {/* What the person is asked is never cut. */}
      {requests.length === 1 && card.line !== "" ? (
        <span className="mt-1 wrap-anywhere text-foreground">{card.line}</span>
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

// Dashed while it is only a plan. A card that is open has the colour of the app.
function edgeOf({ card, draft, open, mark }: Pick<CardProps, "card" | "draft" | "open" | "mark">) {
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
  check: "min-h-14 rounded-lg bg-background",
  other: "min-h-[74px] rounded-[14px] bg-card",
} as const;

/** One step on the drawing. The whole card is one button, and answers can stand inside it. */
export function Card(props: CardProps) {
  const { card, place, open, port, children } = props;
  const shape = card.step.kind === "check" ? shapes.check : shapes.other;
  return (
    <div
      data-step={card.step.id}
      data-loud={card.loud ?? undefined}
      data-open={open || undefined}
      {...answering("card")}
      style={{ left: place.left, top: place.top, width: `${cardWidth / 16}rem` }}
      className={`group/card absolute flex ${layerOf(props)} flex-col justify-center border-[1.5px] text-card-foreground shadow-card transition-[border-color] ${shape} ${edgeOf(props)}`}
    >
      <OpenButton {...props} />
      <div aria-hidden className="pointer-events-none relative px-3 py-1.5">
        <span className="flex items-start gap-2">
          <StepMark agent={card.agent} kind={card.step.kind} />
          <span className="min-w-0 pt-px text-sm leading-5 font-bold tracking-[-0.01em] wrap-anywhere">
            {card.step.name}
          </span>
          <Dot card={card} />
        </span>
        <Words card={card} />
      </div>
      {children ? (
        <div className="relative flex flex-col gap-3 px-3 pb-2.5 select-text">{children}</div>
      ) : null}
      {port}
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

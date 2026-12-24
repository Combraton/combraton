import { HandIcon, SquareTerminalIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { answering } from "../needs-you/answer-key.ts";
import { AgentMark } from "../parts/agent-mark.tsx";
import { StateWord, type Tone } from "../parts/state-word.tsx";
import type { CardModel } from "./cards.ts";

// The loudest card has a thick coloured edge and a halo. Every other card is quiet.
const loud: Readonly<Record<Tone, string>> = {
  needsYou: "border-warning ring-4 ring-warning/24",
  failed: "border-error ring-4 ring-error/20",
  working: "border-info ring-4 ring-info/20",
  quiet: "",
  proved: "",
};

function Mark({ card }: { readonly card: CardModel }) {
  if (card.agent !== null) return <AgentMark agent={card.agent} named />;
  const Icon = card.step.kind === "check" ? SquareTerminalIcon : HandIcon;
  return (
    <span className="inline-flex size-5 shrink-0 items-center justify-center text-muted-foreground">
      <Icon className="size-4" />
    </span>
  );
}

function Words({ card }: { readonly card: CardModel }) {
  const line = card.ahead && !card.loud ? "text-muted-foreground" : "text-foreground";
  // What the person is asked is never cut.
  // A command gets one line more, and the drawing shows whole what is cut all the same.
  const usual = card.command === null ? "line-clamp-2" : "line-clamp-3";
  const clamp = card.requests.length > 0 ? "" : usual;
  return (
    <div className="min-w-0 flex-1">
      {/* In a narrow card the state goes under the name, so that the name keeps its width. */}
      <div className="flex flex-wrap items-start gap-x-2">
        <div className="flex min-w-0 flex-1 basis-36 flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 text-sm leading-5 font-semibold wrap-anywhere">
            {card.step.name}
          </span>
          <span className="text-xs leading-4 text-muted-foreground">{card.who}</span>
        </div>
        {card.state ? (
          <span className={card.loud ? "shrink-0 [&>span]:font-bold" : "shrink-0"}>
            <StateWord {...card.state} />
          </span>
        ) : null}
      </div>
      <p
        data-command-line={card.command === null ? undefined : card.step.id}
        className={`mt-0.5 ${clamp} text-[0.8125rem] leading-4.5 wrap-anywhere ${line}`}
      >
        {card.command === null ? (
          card.line
        ) : (
          <>
            Passes only if <code className="font-mono text-xs">{card.command}</code> does.
          </>
        )}
      </p>
      {card.leads ? (
        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{card.leads}</p>
      ) : null}
      {card.warning ? (
        <p className="mt-1 flex gap-1.5 text-xs leading-4 wrap-anywhere">
          <TriangleAlertIcon className="size-3.5 shrink-0 text-warning" />
          {card.warning}
        </p>
      ) : null}
    </div>
  );
}

// A card that stands out has a thick edge, and one the run has not come to a dashed one.
function edgeOf(card: CardModel): string {
  if (card.loud) return `border-2 ${loud[card.loud]}`;
  return card.ahead ? "border-dashed border-muted-foreground/40" : "";
}

/** One step on the drawing. The whole card is one button, and answers can stand inside it. */
export function Card({
  card,
  label,
  open,
  tabbable,
  onOpen,
  onFocus,
  children,
}: {
  readonly card: CardModel;
  /** What a screen reader says for it. */
  readonly label: string;
  /** Its side panel is open. */
  readonly open: boolean;
  /** Tab reaches one card of a drawing, and the arrow keys reach the others. */
  readonly tabbable: boolean;
  readonly onOpen: () => void;
  readonly onFocus: () => void;
  readonly children?: ReactNode;
}) {
  const edge = edgeOf(card);
  return (
    <div
      data-step={card.step.id}
      data-loud={card.loud ?? undefined}
      {...answering("card")}
      className={`relative min-w-44 max-w-lg flex-1 basis-0 rounded-xl border bg-card text-card-foreground shadow-xs ${edge} ${open ? "outline-2 outline-offset-2 outline-ring" : ""}`}
    >
      <button
        type="button"
        data-after-answer
        aria-label={label}
        aria-expanded={open}
        tabIndex={tabbable ? 0 : -1}
        onClick={onOpen}
        onFocus={onFocus}
        className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div aria-hidden className="pointer-events-none relative flex gap-2.5 px-3 py-1.5">
        <Mark card={card} />
        <Words card={card} />
      </div>
      {children ? (
        <div className="relative flex flex-col gap-4 px-3 pb-3 ps-10.5">{children}</div>
      ) : null}
    </div>
  );
}

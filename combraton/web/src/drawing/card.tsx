import { HandIcon, SquareTerminalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { pressAnswerKey } from "../needs-you/answer-key.ts";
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
  return (
    <div className="min-w-0 flex-1">
      {/* In a narrow card the state goes under the name, so that the name keeps its width. */}
      <div className="flex flex-wrap items-start gap-x-2">
        <div className="flex min-w-0 flex-1 basis-36 flex-wrap items-baseline gap-x-2">
          <span className="text-sm leading-5 font-semibold">{card.step.name}</span>
          <span className="text-xs leading-4 text-muted-foreground">{card.who}</span>
        </div>
        {card.state ? (
          <span className={card.loud ? "shrink-0 [&>span]:font-bold" : "shrink-0"}>
            <StateWord {...card.state} />
          </span>
        ) : null}
      </div>
      <p className={`mt-0.5 line-clamp-2 text-[0.8125rem] leading-4.5 ${line}`}>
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
    </div>
  );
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
  const ahead = card.ahead ? "border-dashed border-muted-foreground/40" : "";
  const edge = card.loud ? `border-2 ${loud[card.loud]}` : ahead;
  return (
    <div
      data-step={card.step.id}
      data-loud={card.loud ?? undefined}
      onKeyDown={card.requests.length > 0 ? pressAnswerKey : undefined}
      className={`relative min-w-44 max-w-lg flex-1 basis-0 rounded-xl border bg-card text-card-foreground shadow-xs ${edge} ${open ? "outline-2 outline-offset-2 outline-ring" : ""}`}
    >
      <button
        type="button"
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
      {children ? <div className="relative px-3 pb-3 ps-10.5">{children}</div> : null}
    </div>
  );
}

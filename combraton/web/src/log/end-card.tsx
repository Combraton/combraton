// How the end of a run and the end of a normal chat look.
import { keysHidden } from "@combraton/drawing";
import type { Receipt } from "@combraton/drawing/views";
import type { ReactNode } from "react";

/** A quiet card at the end of what was done, in the log and under a normal chat. */
export function EndCard({
  label,
  title,
  children,
}: {
  /** The word in front, which also names the card. */
  readonly label: string;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="mt-2 flex flex-col gap-1.5 rounded-xl border border-line-strong bg-card px-3.25 py-2.75 text-sm"
    >
      <p className="wrap-anywhere">
        <b>{label}:</b> {title}
      </p>
      {children}
    </section>
  );
}

// A ring, as on the card of a step that is finished and not checked. Only what passed is filled.
const open = "border-2 border-line-loud";

/** What the checks proved and what is still open. It never says more than they do. */
export function Proof({ proved, notProved }: Pick<Receipt, "proved" | "notProved">) {
  const nothing = "Nothing was proved, because no check ran.";
  const lines = [
    ...proved.map(({ name, line }) => ({ text: `Proved: ${name}. ${line}`, dot: "bg-success" })),
    ...notProved.map((text) => ({ text: `Not proved: ${text}`, dot: open })),
  ];
  const shown = lines.length === 0 ? [{ text: nothing, dot: open }] : lines;
  return (
    <ul className="text-[0.8125rem] text-soft">
      {shown.map(({ text, dot }) => (
        <li key={text} className="flex items-start gap-2 leading-5.5">
          <span aria-hidden className={`mt-1.75 size-2.25 shrink-0 rounded-full ${dot}`} />
          <span className="min-w-0 wrap-anywhere">{keysHidden(text)}</span>
        </li>
      ))}
    </ul>
  );
}

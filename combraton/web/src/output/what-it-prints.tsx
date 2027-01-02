// The parts that the output of a command at work and of an ended one have in common.
import type { ComponentProps, ReactNode, Ref } from "react";

import { CopyButton } from "../parts/copy-button.tsx";

/** The strip over the lines: how many there are, and what can be done with them. */
export function OutputHead({
  words,
  copied,
  children,
}: {
  readonly words: string | null;
  /** The text to copy. Without one there is no button for it. */
  readonly copied: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-y bg-ground px-4 py-1.5 text-[0.8125rem]">
      <h3 className="font-bold">What it prints</h3>
      {words === null ? null : <span className="text-xs text-muted-foreground">{words}</span>}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {children}
        {copied === "" ? null : (
          <CopyButton
            text={() => copied}
            label="Copy what it printed"
            denied="Mark the lines and copy them."
          />
        )}
      </div>
    </div>
  );
}

/** The box in which the lines scroll. The keyboard can scroll it, and nothing reads new lines aloud. */
export function OutputBox({ children, ...props }: ComponentProps<"div">) {
  return (
    <div
      {...props}
      role="region"
      aria-label="What it prints"
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto px-4 py-3 text-xs leading-4.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {children}
    </div>
  );
}

/** The lines as a terminal shows them, with the one that says what failed in red. */
export function OutputLines({
  lines,
  failingAt = null,
  failingLine,
}: {
  readonly lines: readonly string[];
  readonly failingAt?: number | null;
  readonly failingLine?: Ref<HTMLSpanElement>;
}) {
  return (
    <pre className="font-mono whitespace-pre-wrap wrap-anywhere text-soft">
      {lines.map((text, index) => (
        <span
          // oxlint-disable-next-line react/no-array-index-key -- lines of one output never move
          key={index}
          ref={index === failingAt ? failingLine : undefined}
          tabIndex={index === failingAt ? -1 : undefined}
          data-failing={index === failingAt ? "" : undefined}
          className={`block min-h-4.5 outline-none ${index === failingAt ? "font-semibold text-error" : ""}`}
        >
          {text}
        </span>
      ))}
    </pre>
  );
}

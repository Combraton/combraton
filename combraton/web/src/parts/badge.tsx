import type { ReactNode } from "react";

const looks = {
  quiet: "bg-secondary text-secondary-foreground",
  needsYou: "bg-warning/8 text-warning-foreground dark:bg-warning/16",
  failed: "bg-destructive/8 text-destructive-foreground dark:bg-destructive/16",
};

/** A few letters or a number beside a word. It has no green, because only a step's state proves. */
export function Badge({
  look = "quiet",
  children,
}: {
  readonly look?: keyof typeof looks;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-sm px-1 text-xs font-medium tabular-nums ${looks[look]}`}
    >
      {children}
    </span>
  );
}

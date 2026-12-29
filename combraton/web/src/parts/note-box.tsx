import type { ReactNode } from "react";

const looks = {
  /** The person has to do something, or can let it be done. */
  needsYou: "border-warning/60 bg-warning/8 *:first:text-warning",
  /** Somebody is at it. */
  working: "border-info/50 bg-info/5 *:first:text-info-foreground",
  quiet: "bg-card *:first:text-muted-foreground",
};

/** A box among the fields of a panel: what there is to know, why, and the one or two things to do. */
export function NoteBox({
  look,
  sign,
  title,
  children,
  actions = null,
}: {
  readonly look: keyof typeof looks;
  readonly sign: ReactNode;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <div className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-[0.8125rem] ${looks[look]}`}>
      <span aria-hidden className="mt-0.5 shrink-0 [&_svg]:size-4">
        {sign}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-semibold wrap-anywhere">{title}</p>
        {children}
        {actions === null ? null : (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 empty:hidden">{actions}</div>
        )}
      </div>
    </div>
  );
}

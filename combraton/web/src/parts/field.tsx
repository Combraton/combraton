import type { ReactNode } from "react";

/** How every field to type in looks. */
export const fieldLook =
  "w-full min-w-0 rounded-lg border border-input bg-card px-2.5 py-2 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-64";

/** How the name of a field, or of a group of them, looks. */
export const fieldName = "text-[0.8125rem] font-bold";

/** A field with its name above it, so that every field says what it is. */
export function Field({
  label,
  note,
  children,
}: {
  readonly label: ReactNode;
  /** A quiet sentence under the field. */
  readonly note?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${fieldName}`}>
      {label}
      {children}
      {note ? <span className="text-xs font-normal text-muted-foreground">{note}</span> : null}
    </label>
  );
}

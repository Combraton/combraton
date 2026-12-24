import type { ReactNode } from "react";

/** How every field to type in looks. */
export const fieldLook =
  "w-full min-w-0 rounded-lg border border-input bg-popover px-2.5 py-1.5 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-64";

/** A field with its name above it, so that every field says what it is. */
export function Field({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

import type { ReactNode } from "react";

const anyField =
  "w-full min-w-0 rounded-lg border border-input bg-popover px-2.5 font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-64";

/** How every field to type in looks. */
export const fieldLook = `${anyField} py-1.5 text-sm`;

/** A field in the strip over a drawing, as high as the small button beside it. */
export const smallFieldLook = `${anyField} min-h-7 py-[3px] text-[0.8125rem]`;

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

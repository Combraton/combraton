import { type ReactNode, useId } from "react";

const anyField =
  "w-full min-w-0 rounded-lg border border-input bg-card px-2.5 font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-64";

/** How every field to type in looks. */
export const fieldLook = `${anyField} py-2 text-sm`;

/** A field in the strip over a drawing, as high as the small button beside it. */
export const smallFieldLook = `${anyField} min-h-7 py-[3px] text-[0.8125rem]`;

/** How the name of a field, or of a group of them, looks. */
export const fieldName = "text-[0.8125rem] font-bold";

/** As `Field`, for a button that opens a list. In a `label` a press in the list would press it again. */
export function FieldOfButton({
  label,
  children,
}: {
  readonly label: string;
  /** Gets the id of the name. */
  readonly children: (labelId: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${fieldName}`}>
      <span id={id}>{label}</span>
      {children(id)}
    </div>
  );
}

/** A field with its name above it, so that every field says what it is. */
export function Field({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${fieldName}`}>
      {label}
      {children}
    </label>
  );
}

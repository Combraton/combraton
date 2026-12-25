import type { ComponentProps } from "react";

const looks = {
  main: "border-primary bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
  normal:
    "border-input bg-popover text-foreground shadow-xs/5 hover:bg-accent/50 dark:bg-input/32 dark:hover:bg-input/64",
  quiet: "border-transparent text-foreground hover:bg-accent",
  danger:
    "border-input bg-popover text-destructive-foreground shadow-xs/5 hover:border-destructive/32 hover:bg-destructive/4 dark:bg-input/32",
};

const sizes = {
  normal: "h-8 gap-2 px-3 text-sm",
  small: "h-7 gap-1.5 px-2.5 text-sm",
  /** A square for one icon. Give the button an `aria-label`. */
  icon: "size-7 justify-center",
  /** The small squares beside a loop. */
  tiny: "size-6 justify-center aria-disabled:cursor-default aria-disabled:opacity-50 [&_svg]:size-3",
  /** The three buttons that zoom. */
  zoom: "h-7 w-9 justify-center text-[0.8125rem] font-semibold [&_svg]:size-3",
};

/** The one button of our screens. "main" is for the one thing a screen wants the person to do. */
export function Button({
  look = "normal",
  size = "normal",
  wraps = false,
  className = "",
  ...props
}: ComponentProps<"button"> & {
  readonly look?: keyof typeof looks;
  readonly size?: keyof typeof sizes;
  /** Takes more lines where its words do not fit, as on a phone with large letters. */
  readonly wraps?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-(--control-radius) border font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-64 [&_svg]:size-4 [&_svg]:shrink-0 ${looks[look]} ${sizes[size]} ${wraps ? "h-auto! min-h-7 max-w-full py-0.5 text-start whitespace-normal!" : ""} ${className}`}
    />
  );
}

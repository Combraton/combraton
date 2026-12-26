import type { ComponentProps } from "react";

const looks = {
  main: "border-primary bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
  normal:
    "border-input bg-popover text-foreground shadow-xs/5 hover:bg-accent/50 dark:bg-input/32 dark:hover:bg-input/64",
  /** When it is a link of the top line, the one of what is on the screen is pressed. */
  quiet:
    "border-transparent text-foreground hover:bg-accent aria-pressed:border-primary/45 aria-pressed:bg-primary/10",
  /** The person is waited for. */
  attention:
    "border-warning bg-warning/10 text-warning-foreground hover:bg-warning/16 dark:bg-warning/16 dark:hover:bg-warning/24",
  danger:
    "border-input bg-popover text-destructive-foreground shadow-xs/5 hover:border-destructive/32 hover:bg-destructive/4 dark:bg-input/32",
};

const sizes = {
  normal: "min-h-8.5 gap-2 px-3.25 text-[0.84375rem]",
  small: "min-h-7 gap-1.5 px-2.25 text-[0.8125rem]",
  /** The one thing to do next, in the bar under a drawing. */
  big: "min-h-10.5 gap-2 px-5 text-[0.9375rem]",
  /** A square for one icon. Give the button an `aria-label`. */
  icon: "size-7 justify-center",
  /** The small squares beside a loop. */
  tiny: "size-6 justify-center aria-disabled:cursor-default aria-disabled:opacity-50 [&_svg]:size-3",
  /** The three buttons that zoom. */
  zoom: "h-7 w-9 justify-center text-[0.8125rem] [&_svg]:size-3",
};

/** Put on what holds buttons: one that is wider than its place, with large letters, breaks its line. */
export const breakButtons =
  "[&_button.whitespace-nowrap]:max-w-full [&_button.whitespace-nowrap]:whitespace-normal";

/** The one button of our screens. "main" is for the one thing a screen wants the person to do. */
export function Button({
  look = "normal",
  size = "normal",
  className = "",
  ...props
}: ComponentProps<"button"> & {
  readonly look?: keyof typeof looks;
  readonly size?: keyof typeof sizes;
}) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-(--control-radius) border font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-64 [&_svg]:size-4 [&_svg]:shrink-0 ${looks[look]} ${sizes[size]} ${className}`}
    />
  );
}

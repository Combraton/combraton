import type { ReactNode } from "react";

/** One of the words in a `Choice`. */
export interface ChoiceOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
  readonly icon?: ReactNode;
}

/** Two or three words side by side of which one is on. A narrow window shows only their icons. */
export function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
  onAgain,
}: {
  /** What is chosen here, for screen readers. */
  readonly label: string;
  readonly options: readonly ChoiceOption<Value>[];
  /** `null` while none of them is on. */
  readonly value: Value | null;
  readonly onChange: (value: Value) => void;
  /** The one that is on is pressed again, where that still leads somewhere. */
  readonly onAgain?: (() => void) | undefined;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex max-w-full shrink-0 flex-wrap gap-0.5 rounded-[9px] bg-muted p-[3px]"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => {
            if (option.value !== value) onChange(option.value);
            else onAgain?.();
          }}
          className="flex h-7 cursor-pointer items-center gap-1.75 rounded-[7px] px-3 max-md:px-1.75 text-[0.84375rem] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-card [&_svg]:size-3.75"
        >
          {option.icon}
          <span className={option.icon ? "max-md:sr-only" : undefined}>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

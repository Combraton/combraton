import type { ReactNode } from "react";

/** One of the parts of a panel. `count` stands behind its name. */
export interface Tab<Value extends string> {
  readonly value: Value;
  readonly label: string;
  readonly count?: ReactNode;
}

/** The parts of a panel, one of which is open. */
export function Tabs<Value extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  readonly label: string;
  readonly tabs: readonly Tab<Value>[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className="flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[0.84375rem] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:text-foreground"
        >
          <span>{tab.label}</span>
          {tab.count}
        </button>
      ))}
    </div>
  );
}

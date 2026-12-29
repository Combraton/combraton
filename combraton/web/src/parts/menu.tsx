import type { KeyboardEvent, ReactNode } from "react";

import { Button } from "./button.tsx";
import { floatingLook, useFloating } from "./floating.ts";

/** One thing to do in a small menu. */
export interface MenuEntry {
  readonly says: string;
  readonly onPick: () => void;
  readonly isOff?: boolean;
  readonly isDanger?: boolean;
}

const entriesIn = (menu: Element) => [
  ...menu.querySelectorAll<HTMLElement>("[role='menuitem']:not(:disabled)"),
];

const focusFirst = (menu: HTMLElement | null) => {
  if (menu) entriesIn(menu)[0]?.focus();
};

// The arrow keys go round in the menu.
function moveIn(event: KeyboardEvent<HTMLElement>) {
  const all = entriesIn(event.currentTarget);
  const at = all.findIndex((one) => one === document.activeElement);
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  all.at(next % all.length)?.focus();
}

function Entry({
  entry: { says, onPick, isOff = false, isDanger = false },
  close,
}: {
  readonly entry: MenuEntry;
  readonly close: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={isOff}
      onClick={(event) => {
        // The second click of a double click does nothing once more.
        if (event.detail > 1) return;
        close();
        onPick();
      }}
      className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-start text-sm outline-none hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-64 ${isDanger ? "text-destructive-foreground" : ""}`}
    >
      {says}
    </button>
  );
}

/** A button with one sign that opens a few things to do. */
export function Menu({
  label,
  sign,
  entries,
  className = "",
}: {
  readonly label: string;
  readonly sign: ReactNode;
  readonly entries: readonly MenuEntry[];
  readonly className?: string;
}) {
  const { isOpen, close, ofButton, ofBox } = useFloating(190);
  return (
    <>
      <Button
        {...ofButton}
        look="quiet"
        size="icon"
        aria-label={label}
        aria-haspopup="menu"
        className={className}
      >
        {sign}
      </Button>
      <div {...ofBox} role="menu" aria-label={label} className={floatingLook}>
        {isOpen ? (
          <div
            ref={focusFirst}
            onKeyDown={moveIn}
            className="flex min-h-0 flex-col overflow-auto p-1.5"
          >
            {entries.map((entry) => (
              <Entry key={entry.says} entry={entry} close={close} />
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}

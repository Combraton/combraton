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

/** Entries that belong together, under a few words that say what they do. */
interface MenuPart {
  readonly title?: string;
  readonly entries: readonly MenuEntry[];
}

const Part = ({ title, entries, close }: MenuPart & { readonly close: () => void }) => (
  <div
    role="group"
    aria-label={title}
    className="flex flex-col not-first:mt-1.5 not-first:border-t not-first:pt-1.5"
  >
    {title === undefined ? null : (
      <p aria-hidden className="px-2.5 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">
        {title}
      </p>
    )}
    {entries.map((entry) => (
      <Entry key={entry.says} entry={entry} close={close} />
    ))}
  </div>
);

/** A button with one sign that opens a few things to do. */
export function Menu({
  label,
  sign,
  parts,
  className = "",
  isBesideCard = false,
}: {
  readonly label: string;
  readonly sign: ReactNode;
  readonly parts: readonly MenuPart[];
  readonly className?: string;
  /** It opens beside the card that its button stands in, so that it hides no other card. */
  readonly isBesideCard?: boolean;
}) {
  const { isOpen, close, ofButton, ofBox } = useFloating(190, isBesideCard ? "[data-step]" : null);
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
            {parts.map((part, index) => (
              <Part key={part.title ?? index} {...part} close={close} />
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}

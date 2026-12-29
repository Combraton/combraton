// The menu in which the person chooses the program for files and folders, or reads why there is none.
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from "react";

import type { Editors, NoEditors } from "../editors.ts";

const why: Readonly<Record<NoEditors, string>> = {
  away: "This page is open on another computer than the one Combraton runs on. A program would open there, where you cannot see it.",
  notAllowed: "You signed in to this page without the right to open programs.",
  noneFound: "Combraton found no program on this computer that can show files.",
  notKnown: "The page does not know yet which programs are on this computer.",
};

// The arrow keys go round in the menu, and Tab leaves it.
function goAround(event: KeyboardEvent<HTMLElement>, close: () => void) {
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[role='menuitemradio']")];
  const at = all.findIndex((one) => one === document.activeElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
  if (event.key === "Tab") close();
  if (to === undefined) return;
  event.preventDefault();
  all[(to + all.length) % all.length]?.focus();
}

function Choices({
  editors,
  note,
  onClose,
}: {
  readonly editors: Editors;
  /** What it means to change something there. */
  readonly note: string;
  readonly onClose: (keepsKeyboard: boolean) => void;
}) {
  const { ready, chosen, choose } = editors;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => list.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus(), []);
  return (
    <>
      <div
        ref={list}
        role="menu"
        aria-label="Open files and folders in"
        onKeyDown={(event) => goAround(event, () => onClose(false))}
        className="p-1.5"
      >
        <p aria-hidden className="px-2.25 pt-1.25 pb-1.5 text-xs text-muted-foreground">
          Open files and folders in
        </p>
        {ready.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            role="menuitemradio"
            aria-checked={id === chosen}
            tabIndex={-1}
            onClick={() => {
              choose(id);
              onClose(true);
            }}
            className="group flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2.25 text-left text-[0.84375rem] outline-none hover:bg-accent focus-visible:bg-accent aria-checked:bg-secondary"
          >
            <CheckIcon aria-hidden className="invisible size-3.5 group-aria-checked:visible" />
            <span className="min-w-0 wrap-anywhere">{name}</span>
          </button>
        ))}
      </div>
      <p className="mx-3.5 border-t py-2.5 text-xs text-soft">{note}</p>
    </>
  );
}

// A press anywhere else closes the menu, and so does Escape, which then does nothing more.
function useWaysOut(isOpen: boolean, close: (keepsKeyboard: boolean) => void) {
  const box = useRef<HTMLDivElement>(null);
  const onPress = useEffectEvent(({ target }: PointerEvent) => {
    if (target instanceof Node && !box.current?.contains(target)) close(false);
  });
  useEffect(() => {
    if (!isOpen) return undefined;
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [isOpen]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !isOpen) return;
    event.preventDefault();
    close(true);
  };
  return { box, onKeyDown };
}

/** The small button at the end of "Open the folder". The menu stands below the line it is in. */
export function EditorMenu({
  editors,
  noEditors,
  note,
}: {
  readonly editors: Editors | null;
  readonly noEditors: NoEditors;
  readonly note: string;
}) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = (keepsKeyboard: boolean) => {
    setOpen(false);
    if (keepsKeyboard) button.current?.focus();
  };
  const { box, onKeyDown } = useWaysOut(isOpen, close);
  const look =
    editors === null
      ? "gap-1.5 rounded-(--control-radius) px-2.5 text-[0.8125rem] font-semibold"
      : "w-7.5 justify-center rounded-e-(--control-radius) border-s-0";
  return (
    <div ref={box} onKeyDown={onKeyDown} className="flex">
      <button
        ref={button}
        type="button"
        aria-label={editors === null ? undefined : "Choose the editor"}
        aria-haspopup={editors === null ? undefined : "menu"}
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className={`flex min-h-7.5 cursor-pointer items-center border border-input bg-popover shadow-xs/5 outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring dark:bg-input/32 dark:hover:bg-input/64 ${look}`}
      >
        {editors === null ? "No editor here" : null}
        <ChevronDownIcon aria-hidden className="size-3.5" />
      </button>
      {isOpen ? (
        <div className="absolute end-0 top-full z-40 mt-1.5 w-65.5 max-w-full overflow-hidden rounded-xl border bg-popover shadow-card">
          {editors === null ? (
            <p role="status" className="px-3.5 py-2.5 text-xs text-soft">
              {why[noEditors]}
            </p>
          ) : (
            <Choices {...{ editors, note }} onClose={close} />
          )}
        </div>
      ) : null}
    </div>
  );
}

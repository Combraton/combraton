// A small box that a button opens over everything else, such as a menu or a list to search in.
import { type KeyboardEvent, type ToggleEvent, useId, useRef, useState } from "react";

const gap = 6;
const edge = 8;
const enough = 240;

// Under the button, or over it where there is more room. It never leaves the window.
function placeAt(box: HTMLElement, button: HTMLElement, width: number) {
  const at = button.getBoundingClientRect();
  const wide = Math.max(width, at.width);
  const [above, below] = [at.top - gap - edge, innerHeight - at.bottom - gap - edge];
  const isBelow = below >= enough || below >= above;
  const left = Math.max(edge, Math.min(at.left, innerWidth - wide - edge));
  Object.assign(box.style, {
    left: `${left}px`,
    width: `min(${wide}px, 100vw - ${2 * edge}px)`,
    top: isBelow ? `${at.bottom + gap}px` : "auto",
    bottom: isBelow ? "auto" : `${innerHeight - at.top + gap}px`,
    maxHeight: `${isBelow ? below : above}px`,
  });
}

/** How every such box looks. */
export const floatingLook =
  "fixed m-0 flex-col overflow-hidden rounded-xl border bg-popover p-0 text-popover-foreground shadow-raised outline-none open:flex";

/**
 * The browser itself lays the box over the page and closes it at a press beside it. `width` is the
 * least it takes. What stands in it is only drawn while it is open, and takes the keyboard itself.
 */
export function useFloating(width: number) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [isOpen, setOpen] = useState(false);
  const close = () => box.current?.hidePopover();
  return {
    isOpen,
    close,
    ofButton: { ref: button, popoverTarget: id, "aria-expanded": isOpen, "aria-controls": id },
    ofBox: {
      ref: box,
      id,
      popover: "auto" as const,
      onBeforeToggle: ({ newState }: ToggleEvent) => {
        if (newState === "open" && box.current && button.current) {
          placeAt(box.current, button.current, width);
        }
      },
      onToggle: ({ newState }: ToggleEvent) => setOpen(newState === "open"),
      onKeyDown: (event: KeyboardEvent) => {
        // The keys of the page behind it rest, and Escape closes only this box.
        event.stopPropagation();
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        close();
      },
    },
  };
}

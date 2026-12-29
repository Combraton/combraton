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

// Beside what the button stands in, and level with the button. It grows away from the nearer edge of
// the window. Without room on the right it says so, and stands at the button.
function isPutBeside(box: HTMLElement, button: HTMLElement, width: number, around: string) {
  const owner = button.closest(around)?.getBoundingClientRect();
  const left = (owner?.right ?? innerWidth) + 4 * gap;
  if (left + width + edge > innerWidth) return false;
  const { top, bottom } = button.getBoundingClientRect();
  const isHigh = (top + bottom) / 2 < innerHeight / 2;
  const start = Math.max(edge, (isHigh ? top : innerHeight - bottom) - 8 * gap);
  Object.assign(box.style, {
    left: `${left}px`,
    width: `${width}px`,
    top: isHigh ? `${start}px` : "auto",
    bottom: isHigh ? "auto" : `${start}px`,
    maxHeight: `${innerHeight - start - edge}px`,
  });
  return true;
}

/** How every such box looks. */
export const floatingLook =
  "fixed m-0 flex-col overflow-hidden rounded-xl border bg-popover p-0 text-popover-foreground shadow-raised outline-none open:flex";

/**
 * The browser itself lays the box over the page and closes it at a press beside it. `width` is the
 * least it takes. `around` finds what it is to stand beside, where that is not the button. What stands
 * in it is only drawn while it is open, and takes the keyboard itself.
 */
export function useFloating(width: number, around: string | null = null) {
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
        const [own, by] = [box.current, button.current];
        if (newState !== "open" || !own || !by) return;
        if (around === null || !isPutBeside(own, by, width, around)) placeAt(own, by, width);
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

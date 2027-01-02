import { EllipsisIcon } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";

import { Button } from "../parts/button.tsx";

/**
 * The links of the top line that stand behind one button in a small window. `note` is what the app
 * asks there. Both stay on the page while they are hidden, so that the keys of the links work.
 */
export function MoreLinks({
  note,
  children,
}: {
  readonly note: ReactNode;
  readonly children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useOutsidePress(box, isOpen, () => setOpen(false));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !isOpen) return;
    // It closes only this list, and not the panel behind it as well.
    event.preventDefault();
    close();
  };
  return (
    <div ref={box} className="relative" onKeyDown={onKeyDown}>
      <Button
        ref={button}
        look="quiet"
        size="icon"
        className="size-8.5!"
        aria-label="More"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setOpen(!isOpen)}
      >
        <EllipsisIcon aria-hidden />
      </Button>
      <div
        id={id}
        hidden={!isOpen}
        className="absolute end-0 top-full z-40 mt-1.5 w-max max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border bg-card shadow-card"
      >
        {/* A press on a link leads there, and the list has done its work. */}
        <div onClick={close} className="flex flex-col items-start gap-0.5 p-1.5">
          {children}
        </div>
        {note}
      </div>
    </div>
  );
}

// Hears a press anywhere else on the page while the list is open.
function useOutsidePress(
  box: { readonly current: HTMLElement | null },
  isOpen: boolean,
  onPress: () => void,
): void {
  const pressed = useEffectEvent((event: PointerEvent) => {
    if (event.target instanceof Node && !box.current?.contains(event.target)) onPress();
  });
  useEffect(() => {
    if (!isOpen) return undefined;
    window.addEventListener("pointerdown", pressed, true);
    return () => window.removeEventListener("pointerdown", pressed, true);
  }, [isOpen]);
}

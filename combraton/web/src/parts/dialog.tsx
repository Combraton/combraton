import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from "react";

// A browser closes at a second Escape even when the first was turned down, so the key is held.
function useHeldEscape(holds: boolean) {
  useEffect(() => {
    if (!holds) return;
    const hold = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    document.addEventListener("keydown", hold, true);
    return () => document.removeEventListener("keydown", hold, true);
  }, [holds]);
}

// Text marked inside and let go beside the dialog is not a click beside it.
function useClickBeside(box: RefObject<HTMLDialogElement | null>, onClick: () => void) {
  const pressedBeside = useRef(false);
  return {
    onPointerDown: (event: PointerEvent) => {
      pressedBeside.current = event.target === box.current;
    },
    onClick: (event: MouseEvent) => {
      if (pressedBeside.current && event.target === box.current) onClick();
    },
  };
}

/** A question or a form in front of the page. Escape and a click beside it call `onClose`. */
export function Dialog({
  title,
  onClose,
  holds = false,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  /** Something is under way that cannot be stopped: nothing closes the dialog. */
  readonly holds?: boolean;
  readonly children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = box.current;
    // Only `showModal` keeps the keyboard inside and the page behind it still.
    dialog?.showModal();
    // Closing it, not only taking it away, gives the keyboard back to where it was.
    return () => dialog?.close();
  }, []);
  useHeldEscape(holds);
  const close = () => {
    if (!holds) onClose();
  };
  const beside = useClickBeside(box, close);
  return (
    <dialog
      ref={box}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      {...beside}
      className="m-auto w-full max-w-lg rounded-2xl border bg-popover p-0 text-popover-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

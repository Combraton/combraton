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

// The keyboard starts on the title, so that a long dialog opens at its top and is read from there.
function useTitleFocus(focusTitle: number | undefined) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle !== undefined) title.current?.focus();
  }, [focusTitle]);
  return title;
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

// As high as the window allows, so that a part inside can scroll and the rest stay.
const content = "flex max-h-[calc(100dvh-2.5rem)] flex-col gap-4 p-6";

/** A question or a form in front of the page. Escape and a click beside it call `onClose`. */
export function Dialog({
  title,
  onClose,
  holds = false,
  focusTitle,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  /** Something is under way that cannot be stopped: nothing closes the dialog. */
  readonly holds?: boolean;
  /** When given, the keyboard goes to the title at the start and whenever this changes. */
  readonly focusTitle?: number;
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
  const heading = useTitleFocus(focusTitle);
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
      <div className={content}>
        <h2 ref={heading} id={titleId} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

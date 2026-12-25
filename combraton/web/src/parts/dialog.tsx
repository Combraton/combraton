import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as KeyInDialog,
} from "react";
import { XIcon } from "lucide-react";

import { Button } from "./button.tsx";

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

// A title that asks for the keyboard gets it at the start and whenever `focus` changes, so that a long
// dialog opens at its top. Only such a title can take it: else it would get it before an `autoFocus`.
function Title({
  id,
  focus,
  onCross,
  children,
}: {
  readonly id: string;
  readonly focus: number | undefined;
  /** Closes the dialog with a cross beside the title. */
  readonly onCross: (() => void) | undefined;
  readonly children: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus !== undefined) heading.current?.focus();
  }, [focus]);
  return (
    <div className="flex items-start justify-between gap-3">
      <h2
        ref={heading}
        id={id}
        tabIndex={focus === undefined ? undefined : -1}
        className="text-lg font-semibold outline-none"
      >
        {children}
      </h2>
      {onCross ? (
        <Button look="quiet" size="icon" aria-label="Close" onClick={onCross}>
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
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

// What stands around the dialog in the page, such as a panel, must not close with it.
function keepEscape(event: KeyInDialog) {
  if (event.key === "Escape") event.stopPropagation();
}

interface DialogProps {
  readonly title: string;
  readonly onClose: () => void;
  /** Something is under way that cannot be stopped: nothing closes the dialog. */
  readonly holds?: boolean;
  /** When given, the keyboard goes to the title at the start and whenever this changes. */
  readonly focusTitle?: number;
  /** For a long list, which reads better in longer lines. */
  readonly wide?: boolean;
  readonly narrow?: boolean;
  /** A cross beside the title, where the dialog has no buttons of its own below. */
  readonly cross?: boolean;
  readonly children: ReactNode;
}

/** A question or a form in front of the page. Escape and a click beside it call `onClose`. */
export function Dialog({
  title,
  onClose,
  holds = false,
  focusTitle,
  wide = false,
  narrow = false,
  cross = false,
  children,
}: DialogProps) {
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
      // Said in words too, because the app looks for them: then no letter goes to the message box behind.
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={keepEscape}
      {...beside}
      className={`m-auto w-full ${wide ? "max-w-150" : narrow ? "max-w-115" : "max-w-lg"} rounded-2xl border bg-popover p-0 text-popover-foreground shadow-lg backdrop:bg-black/40`}
    >
      <div className={content}>
        <Title id={titleId} focus={focusTitle} onCross={cross ? close : undefined}>
          {title}
        </Title>
        {children}
      </div>
    </dialog>
  );
}

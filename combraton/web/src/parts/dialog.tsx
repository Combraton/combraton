import { type ReactNode, useId, useLayoutEffect, useRef } from "react";

/** A question or a form in front of the page. Escape and a click beside it call `onClose`. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Text marked inside and let go beside the dialog is not a click beside it.
  const pressedBeside = useRef(false);
  useLayoutEffect(() => {
    const dialog = box.current;
    // Only `showModal` keeps the keyboard inside and the page behind it still.
    dialog?.showModal();
    // Closing it, not only taking it away, gives the keyboard back to where it was.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={box}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedBeside.current = event.target === box.current;
      }}
      onClick={(event) => {
        if (pressedBeside.current && event.target === box.current) onClose();
      }}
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

import { WholeName } from "../parts/whole-name.tsx";

/**
 * The small round handle below a card. Dragged to another card it draws an arrow. A click or Enter
 * begins one too, and the next card that is chosen ends it. It comes with the pointer or the keyboard
 * on its card. A finger cannot hover, so it always sees it. The open card has the plus below its
 * middle, so there it stands under the sign, on no words.
 */
export function Port({
  name,
  tabbable,
  isOn,
  onConnect,
}: {
  readonly name: string;
  readonly tabbable: boolean;
  /** An arrow is being drawn from here. */
  readonly isOn: boolean;
  readonly onConnect: () => void;
}) {
  return (
    <WholeName name="Drag to the step that comes after it (C)">
      <button
        type="button"
        data-port
        aria-label={`Connect from ${name}`}
        aria-pressed={isOn}
        tabIndex={tabbable ? 0 : -1}
        onClick={onConnect}
        className="group/port absolute bottom-0 left-1/2 flex size-(--hit) -translate-x-1/2 translate-y-1/2 cursor-crosshair touch-none items-center justify-center rounded-full opacity-0 outline-none group-hover/card:opacity-100 group-has-focus-visible/card:opacity-100 group-data-open/card:left-6 focus-visible:opacity-100 data-shown:opacity-100 pointer-coarse:opacity-100"
        data-shown={isOn || undefined}
      >
        <span className="size-[17px] rounded-full border-2 border-line-loud bg-card group-hover/port:border-primary group-focus-visible/port:border-primary group-focus-visible/port:ring-2 group-focus-visible/port:ring-ring group-aria-pressed/port:border-primary group-aria-pressed/port:bg-primary" />
      </button>
    </WholeName>
  );
}

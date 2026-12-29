import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { useKeyHint } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import { useLargePlaces } from "./large-places.tsx";
import { useSmaller } from "./use-smaller.ts";
import type { useView } from "./use-view.ts";

type Seen = Pick<ReturnType<typeof useView>, "view" | "zoom" | "fit">;

/** Smaller, the whole drawing, larger. Each has a key, which its title says. */
export function Zoom({
  bottom,
  flat,
  seen,
  beside,
  map,
  isInLine,
}: {
  /** How far from the lower edge, so that it stands above the bar. */
  readonly bottom: number;
  /** Side by side, where the free ground is too low for a column. */
  readonly flat: boolean;
  readonly seen: Seen;
  /** What stands at the left of them. */
  readonly beside: ReactNode;
  /** The small picture of a drawing that is larger than its place. */
  readonly map: ReactNode;
  /** The drawing is too wide to stand beside them, so they go into the line over it, if it has one. */
  readonly isInLine: boolean;
}) {
  const { zoom } = useLargePlaces();
  const line = isInLine ? zoom : null;
  const look = line ? "p-px *:w-8" : `p-[3px] shadow-card ${flat ? "" : "flex-col"}`;
  const buttons = (
    // They reach into the space around the line, so it does not grow with them. Else the drawing
    // jumps under the hand that has just made it wide.
    <div className={`flex gap-2.5 ${line ? "-my-1 items-center" : "items-end"}`}>
      {beside}
      <div
        role="group"
        aria-label="Zoom"
        className={`flex gap-0.5 rounded-[10px] border bg-card ${look}`}
      >
        <ZoomButtons seen={seen} />
      </div>
    </div>
  );
  if (line) return createPortal(buttons, line);
  return (
    <div style={{ bottom }} className="absolute right-3.5 z-10 flex flex-col items-end gap-2.5">
      {map}
      {buttons}
    </div>
  );
}

function ZoomButtons({ seen }: { readonly seen: Seen }) {
  const hint = useKeyHint();
  const { smaller, leadsOut } = useSmaller(seen);
  const out = leadsOut ? "Zoom out to the project" : "Zoom out";
  const look = { look: "quiet", size: "zoom" } as const;
  return (
    <>
      <Button
        {...look}
        aria-label={out}
        title={`${out}${hint("drawing.zoomOut")}`}
        // A held Enter key presses the button again and again, and that never leaves the drawing.
        onKeyDown={(event) => {
          if (event.repeat && leadsOut) event.preventDefault();
        }}
        onClick={() => smaller()}
      >
        <MinusIcon aria-hidden />
      </Button>
      <Button {...look} title={`Show the whole drawing${hint("drawing.fit")}`} onClick={seen.fit}>
        Fit
      </Button>
      <Button
        {...look}
        aria-label="Zoom in"
        title={`Zoom in${hint("drawing.zoomIn")}`}
        onClick={() => seen.zoom(smallStep)}
      >
        <PlusIcon aria-hidden />
      </Button>
    </>
  );
}

/** How much one press makes the drawing larger. */
export const smallStep = 1.14;

import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useKeyHint } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";

/** Smaller, the whole drawing, larger. Each has a key, which its title says. */
export function Zoom({
  bottom,
  flat,
  onZoom,
  onFit,
  beside,
}: {
  /** How far from the lower edge, so that it stands above the bar. */
  readonly bottom: number;
  /** Side by side, where the free ground is too low for a column. */
  readonly flat: boolean;
  readonly onZoom: (by: number) => void;
  readonly onFit: () => void;
  /** What stands at the left of them. */
  readonly beside: ReactNode;
}) {
  return (
    <div style={{ bottom }} className="absolute right-3.5 z-10 flex items-end gap-2.5">
      {beside}
      <div
        role="group"
        aria-label="Zoom"
        className={`flex gap-0.5 rounded-[10px] border bg-card p-[3px] shadow-card ${flat ? "" : "flex-col"}`}
      >
        <ZoomButtons onZoom={onZoom} onFit={onFit} />
      </div>
    </div>
  );
}

function ZoomButtons({
  onZoom,
  onFit,
}: {
  readonly onZoom: (by: number) => void;
  readonly onFit: () => void;
}) {
  const hint = useKeyHint();
  const look = { look: "quiet", size: "zoom" } as const;
  return (
    <>
      <Button
        {...look}
        aria-label="Zoom out"
        title={`Zoom out${hint("drawing.zoomOut")}`}
        onClick={() => onZoom(1 / smallStep)}
      >
        <MinusIcon aria-hidden />
      </Button>
      <Button {...look} title={`Show the whole drawing${hint("drawing.fit")}`} onClick={onFit}>
        Fit
      </Button>
      <Button
        {...look}
        aria-label="Zoom in"
        title={`Zoom in${hint("drawing.zoomIn")}`}
        onClick={() => onZoom(smallStep)}
      >
        <PlusIcon aria-hidden />
      </Button>
    </>
  );
}

/** How much one press makes the drawing larger. */
export const smallStep = 1.14;

import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../parts/button.tsx";

/** Smaller, the whole drawing, larger. The keys -, F and + do the same on the drawing. */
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
        <Button
          look="quiet"
          size="zoom"
          aria-label="Zoom out"
          title="Zoom out (-)"
          onClick={() => onZoom(1 / smallStep)}
        >
          <MinusIcon aria-hidden />
        </Button>
        <Button look="quiet" size="zoom" title="Show the whole drawing (F)" onClick={onFit}>
          Fit
        </Button>
        <Button
          look="quiet"
          size="zoom"
          aria-label="Zoom in"
          title="Zoom in (+)"
          onClick={() => onZoom(smallStep)}
        >
          <PlusIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
}

const smallStep = 1.14;

/** What a key press does to the view, or `null` for any other key. */
export function zoomKey({
  key,
  metaKey,
  ctrlKey,
  altKey,
}: {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
}): number | "fit" | null {
  if (metaKey || ctrlKey || altKey) return null;
  if (key === "+" || key === "=") return smallStep;
  if (key === "-") return 1 / smallStep;
  return key === "f" || key === "F" ? "fit" : null;
}

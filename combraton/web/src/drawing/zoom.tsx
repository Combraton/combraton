import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useKeyHint } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import { useSmaller } from "./use-smaller.ts";
import type { useView } from "./use-view.ts";

type Seen = Pick<ReturnType<typeof useView>, "view" | "zoom" | "fit">;

/** Smaller, the whole drawing, larger. Each has a key, which its title says. */
export function Zoom({
  bottom,
  flat,
  seen,
  beside,
}: {
  /** How far from the lower edge, so that it stands above the bar. */
  readonly bottom: number;
  /** Side by side, where the free ground is too low for a column. */
  readonly flat: boolean;
  readonly seen: Seen;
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
        <ZoomButtons seen={seen} />
      </div>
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

// A step as a sheet that lies on what is behind it, with the way back over it.
import { ArrowLeftIcon, PanelRightIcon } from "lucide-react";
import { createContext } from "react";

import { Button } from "../parts/button.tsx";

/** What stands over the sheet of a step. */
export interface Sheet {
  /** Where the way back leads: "Back to the whole workflow". */
  readonly label: string;
  readonly onBack: () => void;
  /** Leads past what is behind to the drawing, where that is not the way back. */
  readonly onDrawing: (() => void) | null;
}

/** Set around the panel of a step in a drawing. Every other side panel has a cross to close it. */
export const SheetContext = createContext<Sheet | null>(null);

/** The way to the drawing where the panel lies over it, in every head that has one. */
export const ShowDrawing = ({ onPress }: { readonly onPress: () => void }) => (
  <Button size="small" onClick={onPress}>
    <PanelRightIcon aria-hidden />
    Show the drawing
  </Button>
);

/** The line over a sheet. Escape leads the same way as its first button, unless the drawing is one. */
export function SheetLine({ label, onBack, onDrawing }: Sheet) {
  return (
    <div className="flex min-h-10.5 shrink-0 items-center gap-2 pe-3.5 text-[0.84375rem]">
      <button
        type="button"
        onClick={onBack}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 self-stretch rounded-sm ps-5 text-start font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ArrowLeftIcon aria-hidden className="size-4 shrink-0" />
        {label}
      </button>
      {onDrawing ? (
        <ShowDrawing onPress={onDrawing} />
      ) : (
        <kbd
          aria-hidden
          className="shrink-0 rounded-[5px] border border-input bg-card px-1.25 font-sans text-xs text-muted-foreground"
        >
          Esc
        </kbd>
      )}
    </div>
  );
}

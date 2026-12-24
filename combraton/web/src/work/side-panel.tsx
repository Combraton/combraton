import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../parts/index.ts";

/** The panel on the right of a drawing. On a narrow window it lies over the drawing. */
export function SidePanel({
  title,
  actions,
  onClose,
  children,
}: {
  readonly title: ReactNode;
  readonly actions?: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  return (
    <aside className="absolute inset-y-0 right-0 z-10 flex w-full max-w-lg min-w-0 flex-col border-l bg-background xl:static xl:w-2/5">
      <header className="flex min-h-12 shrink-0 items-center gap-2 border-b px-3 py-2">
        <div className="min-w-0 flex-1 text-sm font-semibold">{title}</div>
        {actions}
        <Button look="quiet" size="icon" aria-label="Close" onClick={onClose}>
          <XIcon aria-hidden />
        </Button>
      </header>
      {children}
    </aside>
  );
}

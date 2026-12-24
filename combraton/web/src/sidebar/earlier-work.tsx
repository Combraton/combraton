import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

/** Folds older work away in the sidebar. */
export function EarlierWork({
  count,
  children,
}: {
  readonly count: number;
  readonly children: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  if (count === 0) return null;
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row="earlier-work"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-(--sidebar-row-content-inset) py-1 text-left text-xs text-muted-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronRightIcon aria-hidden className={`size-3.5 ${shown ? "rotate-90" : ""}`} />
        Earlier work ({count})
      </button>
      {shown ? <ul>{children}</ul> : null}
    </li>
  );
}

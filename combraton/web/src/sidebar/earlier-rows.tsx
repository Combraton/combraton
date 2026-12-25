import { ChevronRightIcon } from "lucide-react";

/** The button that shows and hides the old finished rows of a list. */
export function EarlierRows({
  count,
  shown,
  parentRow,
  onToggle,
}: {
  readonly count: number;
  readonly shown: boolean;
  /** The row of the heading above, for the arrow keys, when there is one. */
  readonly parentRow?: string;
  readonly onToggle: () => void;
}) {
  if (count === 0) return null;
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row={`${parentRow ?? "work"}:earlier`}
        data-sidebar-parent={parentRow}
        aria-expanded={shown}
        onClick={onToggle}
        className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-[0.78125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronRightIcon aria-hidden className={`size-3.5 ${shown ? "rotate-90" : ""}`} />
        Earlier ({count})
      </button>
    </li>
  );
}

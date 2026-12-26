import { useCallback, useId, useState } from "react";

import { youSaid } from "./memory-words.ts";

/** The person's own words behind a note. A long text shows four lines, and a button shows the rest. */
export function YouSaid({
  quote,
  className = "",
}: {
  readonly quote: string;
  readonly className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [isCut, setCut] = useState(false);
  // Not while it is open: nothing is cut then, and the button would go away with the keyboard on it.
  const measure = useCallback(
    (text: HTMLElement | null) => {
      if (text === null || open) return;
      const look = () => setCut(text.scrollHeight > text.clientHeight + 1);
      const sizes = new ResizeObserver(look);
      sizes.observe(text);
      look();
      return () => sizes.disconnect();
    },
    [open],
  );
  return (
    <div className={className}>
      <p id={id} ref={measure} className={`break-words ${open ? "" : "line-clamp-4"}`}>
        {youSaid(quote)}
      </p>
      {isCut ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="mt-1 cursor-pointer rounded-sm text-muted-foreground underline decoration-foreground/24 underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {open ? "Show less" : "Show all"}
        </button>
      ) : null}
    </div>
  );
}

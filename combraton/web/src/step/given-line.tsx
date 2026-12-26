import { showSentence } from "@combraton/drawing";
import type { GivenMemory } from "@combraton/drawing/views";
import { BookIcon, ChevronRightIcon } from "lucide-react";
import { useId, useState } from "react";

import { YouSaid } from "../memory/you-said.tsx";

function Note({ note }: { readonly note: GivenMemory }) {
  const { text, maybeOutdated, confirmed, quote } = note;
  return (
    <li>
      {showSentence(text)}
      {maybeOutdated ? <span className="text-warning-foreground"> May be out of date.</span> : null}
      {confirmed ? null : quote === undefined ? (
        <span className="text-muted-foreground"> Nobody has confirmed it.</span>
      ) : (
        <YouSaid quote={quote} className="text-muted-foreground" />
      )}
    </li>
  );
}

/** The line in a step's chat that says what its agent got from memory. A click shows the notes. */
export function GivenLine({
  notes,
  onToggle,
}: {
  readonly notes: readonly GivenMemory[];
  /** Called just before the notes open or close, so that the chat can hold the line in its place. */
  readonly onToggle: () => void;
}) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  if (notes.length === 0) return null;
  return (
    <div className="pt-2 text-sm">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => {
          onToggle();
          setOpen(!isOpen);
        }}
        className="flex min-h-7 max-w-full cursor-pointer items-center gap-3 rounded-md px-1 text-start text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <BookIcon aria-hidden className="size-4 shrink-0" />
        Given {notes.length} {notes.length === 1 ? "note" : "notes"} from memory
        <ChevronRightIcon
          aria-hidden
          className={`size-3.5 shrink-0 ${isOpen ? "rotate-90" : "rtl:rotate-180"}`}
        />
      </button>
      <ul
        id={id}
        hidden={!isOpen}
        className="flex list-disc flex-col gap-1 ps-12 pe-2 pb-1 wrap-anywhere"
      >
        {isOpen ? notes.map((note) => <Note key={note.memoryId} note={note} />) : null}
      </ul>
    </div>
  );
}

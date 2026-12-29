// The lines of one changed file, a place at a time.
import { showCommand } from "@combraton/drawing";
import { useMemo, useState } from "react";

import { readableLine } from "./keep-place.ts";
import { type PatchLine, type PatchPlace, placesOf } from "./patch-rows.ts";

const looks = {
  "+": "bg-success/12 text-success-foreground",
  "-": "bg-error-surface text-error-foreground",
  " ": "",
};
const said = { "+": "Added: ", "-": "Removed: ", " ": "" };
const signs = { "+": "+", "-": "−", " ": "" };

function Line({ line: { sign, number, text } }: { readonly line: PatchLine }) {
  return (
    <div {...readableLine} className={`grid grid-cols-[2.125rem_1rem_1fr] ${looks[sign]}`}>
      <span aria-hidden className="text-right text-soft select-none">
        {number}
      </span>
      <span aria-hidden className="text-center select-none">
        {signs[sign]}
      </span>
      <span className="min-w-0 pe-3.5 wrap-anywhere whitespace-pre-wrap">
        <span className="sr-only">{said[sign]}</span>
        {showCommand(text)}
      </span>
    </div>
  );
}

/**
 * Which places to show. It begins with the first, and shows all once the person asks. When another
 * place comes above that one, all are shown too, so that what is read does not go away.
 */
export function usePlaces(patch: string | null) {
  const places = useMemo(() => (patch === null ? [] : placesOf(patch)), [patch]);
  const start = places[0]?.start ?? null;
  const [begin, setBegin] = useState(start);
  const [isAll, setAll] = useState(false);
  if (start !== null && start !== begin) {
    setBegin(start);
    if (begin !== null && start < begin) setAll(true);
  }
  return { places, isAll, setAll };
}

/** The places that are shown, with a thin line between two of them. */
export function PatchLinesView({
  places,
  name,
}: {
  readonly places: readonly PatchPlace[];
  readonly name: string;
}) {
  return (
    <div
      role="group"
      aria-label={`Lines of ${name}`}
      className="border-t bg-card pt-1 pb-1.5 font-mono text-xs/4.75"
    >
      {places.flatMap(({ start, lines }, index) => [
        ...(index === 0 ? [] : [<div key={`before ${start}`} className="my-1 border-t" />]),
        // One flat list: a line that comes to stand in another place stays the same line.
        ...lines.map((line) => <Line key={line.key} line={line} />),
      ])}
    </div>
  );
}

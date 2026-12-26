// What a row of the sidebar looks like, for a chat and for a piece of work alike.
import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { type StateLook, StateWord } from "../parts/state-word.tsx";

/** The box of a row: the open one is a white card, the others are flat. */
export const sideRowLook = (open: boolean) =>
  `rounded-[0.625rem] border ${open ? "border-line-strong bg-card shadow-card forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2" : "border-transparent"}`;

/** The name of a row, on up to two lines. With large text the time goes below it. */
export const sideNameLook =
  "line-clamp-2 min-w-0 grow basis-24 text-[0.84375rem] leading-[1.35] font-semibold break-words";

/** "Finished" with a grey tick: green is only for a command that passed. `isNew` makes it stand out. */
export function FinishedWord({ isNew = false }: { readonly isNew?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap ${isNew ? "font-semibold text-foreground" : ""}`}
    >
      <CheckIcon aria-hidden className="size-3 shrink-0" />
      Finished
    </span>
  );
}

/** The state of a row with its dot, or with the tick when it is finished. */
export const SideState = ({ look }: { readonly look: StateLook }) =>
  look.word === "Finished" ? <FinishedWord /> : <StateWord {...look} />;

/** The second line of a row: its state, and after it who, how far or where. */
export function SideLine({
  state,
  words,
  children,
}: {
  readonly state: ReactNode;
  readonly words: readonly (string | null)[];
  /** Small signs at the end of the line. */
  readonly children?: ReactNode;
}) {
  const said = words.filter((word) => word !== null && word !== "");
  // Each part brings its own dot. At the start of a line the dot is outside the box and cut off.
  return (
    <span className="block min-w-0 overflow-hidden text-xs leading-[1.35] text-muted-foreground">
      <span className="-ms-3 flex flex-wrap items-center">
        {state === null ? null : <span className="flex ps-3">{state}</span>}
        {said.map((word) => (
          <span key={word} className="relative max-w-full truncate ps-3">
            <span aria-hidden className="absolute start-1">
              ·
            </span>
            {word}
          </span>
        ))}
        <span className="flex items-center gap-1.5 ps-1.5 empty:hidden">{children}</span>
      </span>
    </span>
  );
}

/** The small heading of a part of the sidebar. What waits for the person is amber. */
export const SideHeading = ({
  children,
  waits = false,
}: {
  readonly children: ReactNode;
  readonly waits?: boolean;
}) => (
  <li className="list-none">
    <h2
      className={`px-2 pt-3 pb-1 text-xs font-bold ${waits ? "text-warning-foreground" : "text-muted-foreground"}`}
    >
      {children}
    </h2>
  </li>
);

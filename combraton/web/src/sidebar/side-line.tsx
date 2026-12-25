// What a row of the sidebar looks like, for a chat and for a piece of work alike.
import { CheckIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { type StateLook, StateWord } from "../parts/state-word.tsx";

/** The box of a row: the open one is a white card, the others are flat. */
export const sideRowLook = (open: boolean) =>
  `rounded-[0.625rem] border ${open ? "border-line-strong bg-card shadow-card forced-colors:outline-2 forced-colors:-outline-offset-2" : "border-transparent"}`;

/** The name of a row, on up to two lines. */
export const sideNameLook =
  "line-clamp-2 text-[0.84375rem] leading-[1.35] font-semibold break-words";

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
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-[1.35] text-muted-foreground">
      {state}
      {said.map((word, index) => (
        <Fragment key={word}>
          {index === 0 && state === null ? null : <span aria-hidden>·</span>}
          <span className="max-w-full truncate">{word}</span>
        </Fragment>
      ))}
      {children}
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

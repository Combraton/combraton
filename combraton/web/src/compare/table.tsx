// A table of the two paths: one column each, the same rows, stacked in a narrow window.
import type { PathName } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { pathNames } from "../receipt/words.ts";

const rowLook = "@max-2xl/page:block @max-2xl/page:border-t @max-2xl/page:py-2.5";
const headLook =
  "border-t px-3.5 py-3 text-left align-top text-[0.8125rem] font-semibold text-muted-foreground @max-2xl/page:block @max-2xl/page:border-0 @max-2xl/page:py-1";
const cellLook =
  "border-t px-3.5 py-3 align-top break-words @max-2xl/page:block @max-2xl/page:border-0 @max-2xl/page:py-1";

const headCell =
  "px-3.5 py-3 text-left align-top text-[0.8125rem] font-semibold text-muted-foreground @max-2xl/page:block @max-2xl/page:py-1";

/** The table itself, with the headings of its two columns. */
export function PathTable({
  caption,
  first,
  second,
  children,
}: {
  readonly caption: string;
  readonly first: ReactNode;
  readonly second: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-xl border bg-card text-sm text-card-foreground shadow-card @max-2xl/page:block">
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        <col className="w-[21%]" />
        <col />
        <col />
      </colgroup>
      <thead className="bg-background @max-2xl/page:block @max-2xl/page:py-2">
        <tr className="@max-2xl/page:block">
          <td className="@max-2xl/page:hidden" />
          <th scope="col" className={headCell}>
            {first}
          </th>
          <th scope="col" className={headCell}>
            {second}
          </th>
        </tr>
      </thead>
      <tbody className="@max-2xl/page:block">{children}</tbody>
    </table>
  );
}

function Cell({ path, children }: { readonly path: PathName; readonly children: ReactNode }) {
  return (
    <td className={cellLook}>
      <span aria-hidden className="block text-xs text-muted-foreground @2xl/page:hidden">
        {pathNames[path]}
      </span>
      {children}
    </td>
  );
}

/** One thing to compare. In a narrow window each cell says which path it is of. */
export function Row({
  title,
  first,
  second,
}: {
  readonly title: ReactNode;
  readonly first: ReactNode;
  readonly second: ReactNode;
}) {
  return (
    <tr className={rowLook}>
      <th scope="row" className={headLook}>
        {title}
      </th>
      <Cell path="first">{first}</Cell>
      <Cell path="second">{second}</Cell>
    </tr>
  );
}

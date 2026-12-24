// A table of the two paths: one column each, the same rows, stacked in a narrow window.
import type { PathName } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { pathNames } from "../receipt/words.ts";

const rowLook = "@max-2xl:block @max-2xl:border-t @max-2xl:py-2";
const headLook =
  "border-t py-2 pr-3 text-left align-top font-semibold @max-2xl:block @max-2xl:border-0 @max-2xl:py-1";
const cellLook =
  "border-t px-3 py-2 align-top break-words @max-2xl:block @max-2xl:border-0 @max-2xl:px-0 @max-2xl:py-1";

const headCell = "px-3 pb-2 text-left align-top font-normal @max-2xl:block @max-2xl:px-0";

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
    <table className="w-full table-fixed border-separate border-spacing-0 text-sm @max-2xl:block">
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        <col className="w-40" />
        <col />
        <col />
      </colgroup>
      <thead className="@max-2xl:block">
        <tr className="@max-2xl:block">
          <td className="@max-2xl:hidden" />
          <th scope="col" className={headCell}>
            {first}
          </th>
          <th scope="col" className={headCell}>
            {second}
          </th>
        </tr>
      </thead>
      <tbody className="@max-2xl:block">{children}</tbody>
    </table>
  );
}

function Cell({ path, children }: { readonly path: PathName; readonly children: ReactNode }) {
  return (
    <td className={cellLook}>
      <span aria-hidden className="block text-xs text-muted-foreground @2xl:hidden">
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

import type { ReactNode } from "react";

import { breakButtons } from "../parts/button.tsx";

/** The row under the head of a step's panel: its parts, what can be done, and what that opens. */
export function PanelRow({
  parts,
  buttons,
  ways,
  children,
}: {
  readonly parts?: ReactNode;
  readonly buttons?: ReactNode;
  /** The buttons that make a new path. */
  readonly ways?: ReactNode;
  readonly children?: ReactNode;
}) {
  if (!parts && !buttons && !ways && !children) return null;
  return (
    <>
      <div
        className={`flex shrink-0 flex-wrap items-center gap-2 border-b px-3 pb-2 ${breakButtons}`}
      >
        {parts}
        <div className="ms-auto flex flex-wrap gap-1.5">
          {buttons}
          {ways}
        </div>
      </div>
      {children ? <div className="shrink-0 border-b px-4 py-2.5 text-sm">{children}</div> : null}
    </>
  );
}

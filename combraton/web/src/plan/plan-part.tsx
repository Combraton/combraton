// One part of the Plan under its own heading, and the way to it from elsewhere on the page.
import type { ReactNode } from "react";

import { scrollIntoSight } from "../parts/into-sight.ts";

/** The parts of the Plan that something else on the page leads to. */
export type PlanPartName =
  | "answers"
  | "goal"
  | "schedule"
  | "name"
  | "commands"
  | "rules"
  | "history";

/** A heading, a button at its right, and what stands below them. */
export function PlanPart({
  name,
  title,
  action,
  children,
}: {
  readonly name?: PlanPartName;
  readonly title: string;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <section data-part={name} className="flex flex-col gap-1.5 border-b py-3.25 last:border-b-0">
      <div className="flex min-h-6.5 flex-wrap items-center gap-2">
        <h3
          tabIndex={-1}
          className="min-w-0 flex-1 rounded-sm text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Brings a part to the top of the Plan and gives it the keyboard, or the first answer in it that is
 * missing. It says whether the part is on the page already.
 */
export function goToPart(name: PlanPartName): boolean {
  const part = document.querySelector(`[data-part="${name}"]`);
  const missing = part?.querySelector<HTMLElement>("[data-needs-answer]");
  const at = missing ?? part?.querySelector<HTMLElement>("h3");
  if (!part || !at) return false;
  scrollIntoSight(part, { block: "start" });
  at.focus({ preventScroll: true });
  return document.activeElement === at;
}

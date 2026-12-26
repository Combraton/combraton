import type { CallError } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

/** What went wrong and what to do next. Every failed call is shown with this and nothing else. */
export function ProblemNote({
  problem,
  children,
}: {
  readonly problem: Pick<CallError, "message" | "nextAction">;
  /** Buttons, when the next action is one that the app can do. */
  readonly children?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-lg border border-error/40 bg-error-surface px-3 py-2 text-sm"
    >
      <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-error" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">{problem.message}</span> {problem.nextAction}
      </p>
      {children}
    </div>
  );
}

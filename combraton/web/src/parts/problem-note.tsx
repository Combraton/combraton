import type { CallError } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useHost } from "../host.ts";
import { Button } from "./button.tsx";

function OpenFolder() {
  const { openFolder } = useHost();
  return (
    <Button size="small" onClick={openFolder}>
      Open another folder
    </Button>
  );
}

/**
 * What went wrong and what to do next, with a button when the app can do it. Every failed call is
 * shown with this and nothing else.
 */
export function ProblemNote({
  problem,
  children,
}: {
  readonly problem: Pick<CallError, "message" | "nextAction" | "offer">;
  /** More buttons, such as "Try again". */
  readonly children?: ReactNode;
}) {
  const offersFolder = problem.offer === "openFolder";
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-error/40 bg-error-surface px-3 py-2 text-sm"
    >
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-error" />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere">
          <p>
            <span className="font-medium">{problem.message}</span> {problem.nextAction}
          </p>
          {/* The new project opens beside this one, so the person hears that nothing here is lost. */}
          {offersFolder ? (
            <p className="text-[0.8125rem] text-muted-foreground">
              What you began here stays in this project.
            </p>
          ) : null}
        </div>
        {offersFolder ? <OpenFolder /> : null}
        {children}
      </div>
    </div>
  );
}

import type { ReactNode } from "react";

import { Count } from "../bars/count.tsx";
import { type ProjectPage, useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { waitingForYou } from "../sidebar/rows.ts";
import { notHereYet, useAllWork } from "../use-all-work.ts";

const pages: readonly (readonly [ProjectPage, string])[] = [
  ["memory", "Memory"],
  ["templates", "Templates"],
];

function ProjectLinks({
  projectId,
  shown,
}: {
  readonly projectId: string;
  readonly shown: ProjectPage | null;
}) {
  const { openProject, back } = useHost();
  return pages.map(([page, name]) => (
    <Button
      key={page}
      look="quiet"
      size="small"
      aria-pressed={page === shown}
      onClick={() => (page === shown ? back() : openProject(projectId, page))}
    >
      {name}
    </Button>
  ));
}

/**
 * The links at the right of the top line, the same above a drawing and above a chat. The number is
 * counted here, from all work together, so that no two pages can say a different one.
 */
export function PageLinks({
  label = "What waits for you, and this project",
  projectId,
  page: shown = null,
  needsYou,
  onNeedsYou,
  className = "",
  children,
}: {
  /** What these links are of, for screen readers. */
  readonly label?: string;
  /** `null` without a project: then there is no memory and are no templates. */
  readonly projectId: string | null;
  /** The page of the project that is on the screen. Its link goes back to where the person was. */
  readonly page?: ProjectPage | null;
  /** Whether the list of what waits is open. */
  readonly needsYou: boolean;
  readonly onNeedsYou: () => void;
  readonly className?: string;
  /** The links of a piece of work alone. */
  readonly children?: ReactNode;
}) {
  const rows = useAllWork().state;
  const waiting = rows === notHereYet ? null : (waitingForYou(rows)?.count ?? 0);
  return (
    <nav
      aria-label={label}
      className={`-ms-2.5 flex min-w-0 items-center gap-1 overflow-x-auto ${className}`}
    >
      <Button look="quiet" size="small" aria-pressed={needsYou} onClick={onNeedsYou}>
        Needs you
        <Count value={waiting} />
      </Button>
      {children}
      {projectId === null ? null : <ProjectLinks projectId={projectId} shown={shown} />}
    </nav>
  );
}

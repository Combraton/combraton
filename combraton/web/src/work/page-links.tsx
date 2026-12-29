import type { KeyName } from "@combraton/drawing/keys";
import type { ReactNode } from "react";

import { Count } from "../bars/count.tsx";
import { type ProjectPage, useHost } from "../host.ts";
import { Corner } from "../keys/corner.tsx";
import { useKeyHint, usePageKeys } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import { waitingForYou } from "../sidebar/rows.ts";
import { notHereYet, useAllWork } from "../use-all-work.ts";
import { MoreLinks } from "./more-links.tsx";

const pages: readonly (readonly [ProjectPage, string, KeyName])[] = [
  ["memory", "Memory", "navigation.memory"],
  ["templates", "Templates", "navigation.templates"],
];

function ProjectLinks({
  projectId,
  shown,
  inTemplate,
}: {
  readonly projectId: string;
  readonly shown: ProjectPage | null;
  readonly inTemplate: boolean;
}) {
  const { openProject, leaveTemplate, back } = useHost();
  const hint = useKeyHint();
  const press = (page: ProjectPage) => {
    if (page === shown) back();
    else if (page === "templates" && inTemplate) leaveTemplate(projectId);
    else openProject(projectId, page);
  };
  usePageKeys("workflowPageOpen", {
    "navigation.memory": () => press("memory"),
    "navigation.templates": () => press("templates"),
  });
  return pages.map(([page, name, key]) => (
    <Button
      key={page}
      look="quiet"
      size="small"
      aria-pressed={page === shown}
      title={`${name}${hint(key)}`}
      onClick={() => press(page)}
    >
      {name}
    </Button>
  ));
}

// The keys that go elsewhere in the app, from any page of ours. `leadsTo` is `null` on the page of
// the project itself.
function useAppKeys(leadsTo: string | null, projectId: string | null, onNeedsYou: () => void) {
  const { newChat, openProject, openProjects, openSearch } = useHost();
  usePageKeys("workflowPageOpen", {
    "navigation.needsYou": onNeedsYou,
    "navigation.newChat": () => newChat(projectId),
    "navigation.project": leadsTo === null ? undefined : () => openProject(leadsTo, "work"),
    "navigation.projects": openProjects,
    "sidebar.search": openSearch,
  });
}

// The number is counted here, from all work together, so that no two pages can say a different one.
function NeedsYouLink({
  isOpen,
  onPress,
}: {
  readonly isOpen: boolean;
  readonly onPress: () => void;
}) {
  const rows = useAllWork().state;
  const hint = useKeyHint();
  return (
    <Button
      look="quiet"
      size="small"
      aria-pressed={isOpen}
      title={`Needs you${hint("navigation.needsYou")}`}
      onClick={onPress}
    >
      Needs you
      <Count value={rows === notHereYet ? null : (waitingForYou(rows)?.count ?? 0)} />
    </Button>
  );
}

/**
 * The links at the right of the top line, the same above a drawing and above a chat. Their keys, and
 * those that go elsewhere in the app, work on our pages and not above a chat.
 */
export function PageLinks({
  label = "What waits for you, and this project",
  projectId,
  page: shown = null,
  inTemplate = false,
  needsYou,
  onNeedsYou,
  className = "",
  folded = null,
  children,
}: {
  /** What these links are of, for screen readers. */
  readonly label?: string;
  /** `null` without a project: then there is no memory and are no templates. */
  readonly projectId: string | null;
  /** The page of the project that is on the screen. Its link goes back to where the person was. */
  readonly page?: ProjectPage | null;
  /** One of the templates is on the screen. The link to all of them goes out of it for good. */
  readonly inTemplate?: boolean;
  /** Whether the list of what waits is open. */
  readonly needsYou: boolean;
  readonly onNeedsYou: () => void;
  readonly className?: string;
  /** In a small window only what waits stays in sight. The rest, and this `note`, are behind "More". */
  readonly folded?: { readonly note: ReactNode } | null;
  /** The links of a piece of work alone. */
  readonly children?: ReactNode;
}) {
  useAppKeys(shown === "work" ? null : projectId, projectId, onNeedsYou);
  const links = (
    <>
      {children}
      {projectId === null ? null : <ProjectLinks {...{ projectId, shown, inTemplate }} />}
    </>
  );
  return (
    <nav
      aria-label={label}
      className={`-ms-2.5 flex min-w-0 items-center gap-1 ${folded ? "" : "overflow-x-auto"} ${className}`}
    >
      <NeedsYouLink isOpen={needsYou} onPress={onNeedsYou} />
      {folded ? <MoreLinks note={folded.note}>{links}</MoreLinks> : links}
      <Corner isShort={folded !== null} />
    </nav>
  );
}

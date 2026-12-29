// What we put in the top line of every chat: the links to what waits for the person, and to the
// pages of its project.
import { scopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { EnvironmentProject } from "@combraton-base/client-runtime/state/shell";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { PageLinks } from "@combraton/web";
import type { ReactNode } from "react";

import { closeBeside, openNeedsYou, useBesideChat } from "./besideChat";
import { CombratonScreens } from "./host";
import { useIsQuickChat } from "./plainChat";

/**
 * The app's own line of a chat, `children`, with our links after it. Without room for both they go
 * on a second line, as above a drawing. The app's small buttons lie in the corner of the first line.
 */
export function ChatTop({
  threadRef,
  project,
  oneButton,
  children,
}: {
  /** `null` where the links are left out: a chat in a window of its own leads nowhere else. */
  readonly threadRef: ScopedThreadRef | null;
  readonly project: EnvironmentProject | null;
  /** Only one of the app's buttons is in the corner, because a panel beside the chat has the rest. */
  readonly oneButton: boolean;
  readonly children: ReactNode;
}) {
  if (threadRef === null) return children;
  // With large letters on a phone, or beside the window's own buttons in a small window, the app's
  // buttons leave no room for the name and the switch. Then these stand below the buttons,
  // and the links take as many lines as they need.
  const below = "@max-[17.5rem]:pt-(--workspace-topbar-height) @max-[17.5rem]:*:first:pr-0";
  // At the very least the name of the chat and the switch, without the project.
  const onlyName =
    "@max-[10rem]:[&_li:first-child:not(:last-child)]:hidden @max-[10rem]:[&_li:first-child+li:not(:last-child)]:hidden";
  return (
    <div className="@container min-w-0 flex-1">
      {/* The first line is as high as the switch, also for a new chat, which has none. */}
      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 *:first:min-h-8.5 ${below} ${onlyName}`}
      >
        {children}
        <CombratonScreens environmentId={threadRef.environmentId}>
          <Links {...{ threadRef, project, oneButton }} />
        </CombratonScreens>
      </div>
    </div>
  );
}

function Links({
  threadRef,
  project,
  oneButton,
}: Pick<Parameters<typeof ChatTop>[0], "project" | "oneButton"> & {
  readonly threadRef: ScopedThreadRef;
}) {
  const isQuick = useIsQuickChat(threadRef.environmentId, project?.id ?? null);
  const chat = scopedThreadKey(threadRef);
  const isOpen = useBesideChat(chat) === "needsYou";
  // The line of the app keeps clear of its buttons itself. In one line ours stand in that room.
  const room = oneButton ? "@2xl:-ms-10 @2xl:me-10" : "@2xl:-ms-24 @2xl:me-24";
  return (
    <PageLinks
      projectId={project === null || isQuick ? null : project.id}
      needsYou={isOpen}
      onNeedsYou={() => (isOpen ? closeBeside(chat) : openNeedsYou(chat))}
      className={`@max-2xl:w-full @max-[17.5rem]:flex-wrap ${room}`}
    />
  );
}

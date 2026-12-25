// The keys of our pages and what they reach in the app: the theme, a new chat and the sidebar.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, ProjectId } from "@combraton-base/contracts";
import type { Host } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";

import { openCommandPalette } from "../commandPaletteBus";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { useClientSettings } from "../hooks/useSettings";
import { setAppearanceMode, useRenderedAppearance } from "../hooks/useTheme";
import { primaryServerKeybindingsAtom } from "../state/server";
import { keysFrom } from "./keys";
import { typeIntoChat } from "./typeIntoChat";
import { goInSidebar, PanelRoom } from "./SidebarKeeper";

type Reached =
  | "keys"
  | "typeIntoChat"
  | "look"
  | "newChat"
  | "openSearch"
  | "openProjects"
  | "PanelRoom";

/** What our screens need from the app for their keys and the small buttons of the top line. */
export function useKeys(environmentId: EnvironmentId): Pick<Host, Reached> {
  const navigate = useNavigate();
  const table = useAtomValue(primaryServerKeybindingsAtom);
  const sends = useClientSettings((settings) => settings.sendShortcut);
  const isDark = useRenderedAppearance() === "dark";
  const openNewChat = useNewThreadHandler();
  return {
    keys: keysFrom(
      table,
      () => void navigate({ to: "/settings/keybindings" }),
      navigator.platform,
      sends,
    ),
    typeIntoChat,
    look: { isDark, change: () => void setAppearanceMode(isDark ? "light" : "dark") },
    newChat: (projectId) => {
      if (projectId === null) openCommandPalette({ open: "new-thread-in" });
      else void openNewChat(scopeProjectRef(environmentId, ProjectId.make(projectId)));
    },
    openSearch: () => goInSidebar("search"),
    openProjects: () => goInSidebar("projects"),
    PanelRoom,
  };
}

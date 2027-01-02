// The keys of our pages and what they reach in the app: the theme, a new chat and the sidebar.
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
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
import { changeBox } from "./startBoxes";
import { goToSearch, PanelRoom } from "./SidebarKeeper";
import { typeIntoChat } from "./typeIntoChat";

type Reached =
  | "keys"
  | "typeIntoChat"
  | "look"
  | "newChat"
  | "newWorkflow"
  | "openSearch"
  | "openProjects"
  | "openFolder"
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
    newWorkflow: (projectId) => {
      const project = scopeProjectRef(environmentId, ProjectId.make(projectId));
      void openNewChat(project).then((opened) => {
        if (opened === null) return;
        const boxKey = scopedThreadKey(scopeThreadRef(environmentId, opened.threadId));
        changeBox(boxKey, { kind: "workflow", replaces: null });
      });
    },
    openSearch: goToSearch,
    openProjects: () => void navigate({ to: "/projects" }),
    openFolder: () => openCommandPalette({ open: "add-project" }),
    PanelRoom,
  };
}

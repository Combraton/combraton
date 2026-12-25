import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useGT } from "gt-react";

import { OpenProject } from "../combraton/OpenProject";
import { openCommandPalette } from "../commandPaletteBus";
import { isElectron } from "../env";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrimaryEnvironmentId } from "../state/environments";
import { SidebarInset } from "./ui/sidebar";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

export function NoProjectsHero() {
  const gt = useGT();
  const contentArea = workspaceAreaProps("home", 1, gt`Home`);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { scratchEnvironmentId, startScratchThread } = useScratchProject();
  const scratchTargetEnvironmentId = scratchEnvironmentId(primaryEnvironmentId);

  return (
    <SidebarInset
      {...contentArea}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-background">
        {/* The desktop window only moves where CSS opts in, so keep a titlebar strip. */}
        {isElectron ? <WorkspacePageHeader electron /> : null}
        <OpenProject
          environmentId={primaryEnvironmentId}
          onChoose={() => openCommandPalette({ open: "add-project" })}
          onWithout={
            scratchTargetEnvironmentId === null
              ? null
              : () => void startScratchThread(scratchTargetEnvironmentId)
          }
        />
      </div>
    </SidebarInset>
  );
}

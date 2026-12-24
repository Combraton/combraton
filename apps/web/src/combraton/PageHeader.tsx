import type { ReactNode } from "react";

import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";

// What is left above and below a button of 1.75rem, with the border, in the height of the app's line.
const room = { paddingBlock: "calc((var(--workspace-topbar-height) - 1.75rem - 1px) / 2)" };

/**
 * The app's top line around ours, and as high. It grows only when the links find no room beside the
 * name and go on a second line.
 */
export const PageHeader = ({ children }: { readonly children: ReactNode }) => (
  <WorkspacePageHeader
    electron={isElectron}
    className="h-auto! max-h-none! flex-wrap gap-y-1 border-b"
    style={room}
  >
    {children}
  </WorkspacePageHeader>
);

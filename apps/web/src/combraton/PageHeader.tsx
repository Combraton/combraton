import type { ReactNode } from "react";

import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";

/**
 * How a top line of ours looks, above a chat too, so that nothing moves between a chat and its
 * drawing. With the switch and the border in it, it is as high as the app's.
 */
export const topLine = {
  className: "gap-y-2.5 border-b bg-card",
  style: { paddingBlock: "calc((var(--workspace-topbar-height) - 2.125rem - 1px) / 2)" },
};

/**
 * The app's top line around ours, and as high. It grows only when the links find no room beside the
 * name and go on a second line.
 */
export const PageHeader = ({ children }: { readonly children: ReactNode }) => (
  <WorkspacePageHeader
    electron={isElectron}
    className={`@container h-auto! max-h-none! flex-wrap ${topLine.className}`}
    style={topLine.style}
  >
    {children}
  </WorkspacePageHeader>
);

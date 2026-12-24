import type { ReactNode } from "react";

import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";

/** The app's top line around ours. What finds no room beside the name goes on a second line. */
export const PageHeader = ({ children }: { readonly children: ReactNode }) => (
  <WorkspacePageHeader
    electron={isElectron}
    className="h-auto! max-h-none! flex-wrap gap-y-1 border-b py-3"
  >
    {children}
  </WorkspacePageHeader>
);

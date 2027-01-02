// The folder of a new chat, in a line of its own over the message box.
import type { EnvironmentId } from "@combraton-base/contracts";
import { FolderLine, NameTipContext } from "@combraton/web";

import { useServerConfigs } from "../state/entities";
import { shortFolder } from "./allProjects";
import { nameTip } from "./NameTip";

/** Shows it as short as a person writes it, with a button that changes it. */
export function NewChatFolder({
  project,
  onChange,
}: {
  readonly project: { readonly environmentId: EnvironmentId; readonly workspaceRoot: string };
  readonly onChange: () => void;
}) {
  const home = useServerConfigs().get(project.environmentId)?.homeDirectory;
  return (
    <NameTipContext value={nameTip}>
      <FolderLine folder={shortFolder(project.workspaceRoot, home)} onChange={onChange} />
    </NameTipContext>
  );
}

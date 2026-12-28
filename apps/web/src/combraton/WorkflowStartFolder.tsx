// The list of folders above the message box, for a chat without a project that is to start a workflow.
import { pickableProjectGroups } from "@combraton-base/client-runtime/state/project-grouping";
import { lazy, Suspense } from "react";

import { openCommandPalette } from "../commandPaletteBus";
import { useSortedProjectGroups } from "../components/CommandPaletteLookups";
import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import { buildSidebarProjectPickerEntries } from "../sidebarProjectGrouping";
import { useServerConfigs } from "../state/entities";
import { useEnvironmentIdentities } from "../state/environments";
import { shortFolder } from "./allProjects";
import { holdsSecret, useMoveNewChat } from "./moveNewChat";

const List = lazy(() =>
  import("@combraton/web/choose-folder").then((module) => ({ default: module.ChooseFolder })),
);

/** The projects in the order of the search window, each with its folder. A click takes the chat there. */
export function WorkflowStartFolder({ draftId }: { readonly draftId: DraftId }) {
  const computers = new Map(
    useEnvironmentIdentities().map(({ environmentId, label }) => [environmentId, label] as const),
  );
  const configs = useServerConfigs();
  const move = useMoveNewChat();
  const projects = buildSidebarProjectPickerEntries({
    groups: pickableProjectGroups(useSortedProjectGroups(computers)),
    preferredProjectRef: null,
  }).filter(({ targetProject }) => !targetProject.isScratch);
  const here = useComposerDraftStore((drafts) => drafts.getDraftSession(draftId)?.environmentId);
  const isSecret = useComposerDraftStore(() => holdsSecret(draftId));
  const isFar = projects.some(({ targetProject }) => targetProject.environmentId !== here);
  return (
    <Suspense fallback={null}>
      <List
        wordsStay={isSecret && isFar}
        folders={projects.map(({ group, targetProject: { environmentId, workspaceRoot } }) => {
          const folder = shortFolder(workspaceRoot, configs.get(environmentId)?.homeDirectory);
          const computer = isFar ? computers.get(environmentId) : undefined;
          return {
            key: group.projectKey,
            name: group.displayName,
            folder: computer === undefined ? folder : `${folder} on ${computer}`,
          };
        })}
        onChoose={(key) => {
          const chosen = projects.find(({ group }) => group.projectKey === key);
          if (chosen) void move(draftId, chosen.targetProject);
        }}
        onOther={() => openCommandPalette({ open: "add-project", draftId })}
      />
    </Suspense>
  );
}

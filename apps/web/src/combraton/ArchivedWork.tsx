// The archived work on the settings page with the archived chats.
import { useGT } from "gt-react";
import { ArchiveX } from "lucide-react";

import { SettingsRow, SettingsSection } from "../components/settings/settingsLayout";
import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { useProjects } from "../state/entities";
import { usePlacedRows } from "./allWork";
import { unarchive } from "./archiveWork";
import { callsFor } from "./calls";

/** One piece of archived work as the list shows it. */
export interface ArchivedEntry {
  readonly key: string;
  readonly title: string;
  readonly projectName: string;
}

/** The list itself. It is not there while nothing is archived. */
export function ArchivedWorkList({
  work,
  onUnarchive,
}: {
  readonly work: readonly ArchivedEntry[];
  readonly onUnarchive: (key: string) => void;
}) {
  const gt = useGT();
  if (work.length === 0) return null;
  return (
    <SettingsSection title={gt`Archived work`}>
      {work.map(({ key, title, projectName }) => (
        <SettingsRow
          key={key}
          title={title}
          description={projectName}
          control={
            <SharedTooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={gt`Unarchive ${{ title }}`}
                  onClick={() => onUnarchive(key)}
                />
              }
              label={gt`Unarchive`}
            >
              <ArchiveX className="size-3.5" />
            </SharedTooltipTrigger>
          }
        />
      ))}
    </SettingsSection>
  );
}

/** Whether any work is archived, so that the page does not say that nothing is. */
export const useHasArchivedWork = (): boolean => usePlacedRows().some(({ row }) => row.archived);

/** The archived work of every server the app knows, newest change first. */
export function ArchivedWork() {
  const projects = useProjects();
  const placed = usePlacedRows()
    .filter(({ row }) => row.archived)
    .toSorted((a, b) => b.row.updatedAt.localeCompare(a.row.updatedAt))
    .map(({ environmentId, row }) => ({
      key: `${environmentId}:${row.workId}`,
      workId: row.workId,
      title: row.title,
      projectName:
        projects.find((one) => one.environmentId === environmentId && one.id === row.projectId)
          ?.title ?? "",
      archiveWork: callsFor(environmentId).archiveWork,
    }));
  const bringBack = (key: string) => {
    const target = placed.find((one) => one.key === key);
    if (target) void unarchive(target);
  };
  return <ArchivedWorkList work={placed} onUnarchive={bringBack} />;
}

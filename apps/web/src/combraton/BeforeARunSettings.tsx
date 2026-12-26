// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
import type { EnvironmentId, ProjectId } from "@combraton-base/contracts";
import { useNavigate } from "@tanstack/react-router";

import { SettingsRow, SettingsSection } from "../components/settings/settingsLayout";
import { Button } from "../components/ui/button";

interface Checkout {
  readonly environmentId: EnvironmentId;
  readonly id: ProjectId;
  readonly workspaceRoot: string;
}

/** In the settings of a project: the way to "Before a run" on its page Templates, which the search leads here for. */
export function BeforeARunSettings({ checkouts }: { readonly checkouts: readonly Checkout[] }) {
  const navigate = useNavigate();
  return (
    <SettingsSection id="before-a-run" title="Before a run">
      {checkouts.map(({ environmentId, id, workspaceRoot }) => (
        <SettingsRow
          key={`${environmentId}:${id}`}
          title={checkouts.length === 1 ? "New folder of a run" : workspaceRoot}
          description="Which command gets it ready, and which files are copied into it."
          control={
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void navigate({
                  to: "/project/$environmentId/$projectId/$page",
                  params: { environmentId, projectId: id, page: "setup" },
                })
              }
            >
              Open
            </Button>
          }
        />
      ))}
    </SettingsSection>
  );
}

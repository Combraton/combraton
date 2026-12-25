import { CallsContext } from "@combraton/web";
import { OldFolders, oldFoldersTitle } from "@combraton/web/old-folders";

import { useSettingsScope } from "../components/settings/SettingsScopeContext";
import { SettingsSection } from "../components/settings/settingsLayout";
import { callsFor } from "./calls";

/** The folders of old runs in the storage settings, for each server that is chosen there. */
export function OldFoldersSections() {
  const { scope, connectedEnvironments } = useSettingsScope();
  if (scope.kind === "project" || scope.kind === "checkout") return null;
  const isOnlyOne = connectedEnvironments.length === 1;
  return connectedEnvironments.map(({ environmentId, label }) => (
    <SettingsSection
      key={environmentId}
      id={isOnlyOne ? "old-run-folders" : `old-run-folders-${environmentId}`}
      title={oldFoldersTitle(isOnlyOne ? null : label)}
    >
      <CallsContext value={callsFor(environmentId)}>
        <div className="p-3 sm:p-4">
          <OldFolders />
        </div>
      </CallsContext>
    </SettingsSection>
  ));
}

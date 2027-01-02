// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
import type { ModelSelection, ServerProvider } from "@combraton-base/contracts";
import { usualModel } from "@combraton-base/shared/usualModel";

import {
  SettingResetButton,
  SettingsRow,
  SettingsSection,
} from "../components/settings/settingsLayout";
import { useSettingsScope } from "../components/settings/SettingsScopeContext";
import { useScopedModelDisabledReason } from "../components/settings/useScopedModelAvailability";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "../components/settings/useScopedSettings";
import { toastManager } from "../components/ui/toast";
import { type ProviderInstanceEntry, providerInstanceEntriesFor } from "../providerInstances";
import { useEnvironmentProvidersIgnoringCheckedAt } from "../state/environments";
import { agentDefaultNote } from "./agentDefaultNote";
import { AgentDefaultPickers } from "./AgentDefaultPickers";

interface RowProps {
  readonly entry: ProviderInstanceEntry;
  readonly entries: readonly ProviderInstanceEntry[];
  readonly providers: readonly ServerProvider[];
}

function AgentDefaultRow({ entry, entries, providers }: RowProps) {
  const { instanceId } = entry;
  const environmentId = useSettingsScope().target?.environmentId ?? null;
  const settings = useScopedSettings();
  const update = useUpdateScopedSettings();
  const isMixed = useScopedSettingsMixed(["defaultModelSelectionByAgent"]);
  const whyOff = useScopedModelDisabledReason(settings, entries);
  const own = settings.defaultModelSelectionByAgent[instanceId];
  const shown = usualModel(entry.snapshot, settings, null, null);
  const save = (value: ModelSelection | null) => {
    const reason = value && whyOff(instanceId, value.model);
    if (reason) {
      toastManager.add({ type: "error", title: "Default not saved", description: reason });
      return;
    }
    update({ defaultModelSelectionByAgent: { [instanceId]: value } });
  };
  return (
    <SettingsRow
      serverScoped
      settingKeys={["defaultModelSelectionByAgent"]}
      mixed={isMixed}
      title={entry.displayName}
      status={agentDefaultNote(entry.snapshot, own?.model, shown)}
      resetAction={
        own === undefined ? null : (
          <SettingResetButton
            ariaLabel={`Reset the default for ${entry.displayName}`}
            onClick={() => save(null)}
          />
        )
      }
      control={
        shown === null ? (
          <span className="text-sm text-muted-foreground">No models known yet</span>
        ) : (
          <AgentDefaultPickers
            {...{ entry, providers, settings, environmentId, shown, whyOff, save }}
          />
        )
      }
    />
  );
}

/** In the settings: the model and the effort that each set-up agent starts with, a row for each one. */
export function AgentDefaults() {
  const { scope, target } = useSettingsScope();
  const settings = useScopedSettings();
  const known = useEnvironmentProvidersIgnoringCheckedAt();
  const providers = target ? (known.get(target.environmentId) ?? []) : [];
  const entries = providerInstanceEntriesFor(providers, settings, null).filter(
    ({ enabled, isAvailable, snapshot }) => enabled && isAvailable && snapshot.installed,
  );
  const isOfProject = scope.kind === "project" || scope.kind === "checkout";
  if (isOfProject || entries.length === 0) return null;
  return (
    <SettingsSection
      id="agent-defaults"
      title="Default for each agent"
      description="Used for each step that names no model. New chats take your default model. Without one, they take the default here of the agent you used last."
    >
      {entries.map((entry) => (
        <AgentDefaultRow key={entry.instanceId} {...{ entry, entries, providers }} />
      ))}
    </SettingsSection>
  );
}

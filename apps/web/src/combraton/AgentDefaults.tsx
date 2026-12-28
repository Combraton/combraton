// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
import type { ModelSelection, ServerProvider, UnifiedSettings } from "@combraton-base/contracts";
import { createModelSelection, pickModelSelection } from "@combraton-base/shared/model";
import { usualModel } from "@combraton-base/shared/usualModel";
import { modelName } from "@combraton/drawing";

import { ProviderModelPicker } from "../components/chat/ProviderModelPicker";
import { TraitsPicker } from "../components/chat/TraitsPicker";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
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
import { getCustomModelOptionsByInstance } from "../modelSelection";
import { type ProviderInstanceEntry, providerInstanceEntriesFor } from "../providerInstances";
import { useEnvironmentProvidersIgnoringCheckedAt } from "../state/environments";

interface RowProps {
  readonly entry: ProviderInstanceEntry;
  readonly entries: readonly ProviderInstanceEntry[];
  readonly providers: readonly ServerProvider[];
}

/** Why the chosen model is not the one that is shown, or `null`. */
function whyAnother(entry: ProviderInstanceEntry, own: string | undefined, shown?: string) {
  if (own === undefined || own === shown) return null;
  const listed = entry.models.map(({ slug, name }) => ({ model: slug, name }));
  return `${modelName(own, listed)} is hidden or not offered now, so this one is used.`;
}

interface PickersProps extends Pick<RowProps, "entry" | "providers"> {
  readonly settings: UnifiedSettings;
  readonly shown: ModelSelection;
  readonly whyOff: ReturnType<typeof useScopedModelDisabledReason>;
  readonly save: (value: ModelSelection) => void;
}

function Pickers({ entry, providers, settings, shown, whyOff, save }: PickersProps) {
  const { instanceId } = entry;
  const { target } = useSettingsScope();
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      <ProviderModelPicker
        environmentId={target?.environmentId ?? null}
        activeInstanceId={instanceId}
        model={shown.model}
        lockedProvider={null}
        instanceEntries={[entry]}
        modelOptionsByInstance={getCustomModelOptionsByInstance(
          settings,
          providers,
          instanceId,
          shown.model,
        )}
        triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
        triggerAriaLabel={`Default model for ${entry.displayName}`}
        getModelDisabledReason={whyOff}
        onInstanceModelChange={(_, model) => save(pickModelSelection(shown, instanceId, model))}
      />
      <TraitsPicker
        provider={entry.driverKind}
        models={entry.models}
        model={shown.model}
        modelOptions={shown.options ?? []}
        allowPromptInjectedEffort={false}
        triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
        onModelOptionsChange={(options) =>
          save(createModelSelection(instanceId, shown.model, options))
        }
      />
    </div>
  );
}

function AgentDefaultRow({ entry, entries, providers }: RowProps) {
  const { instanceId } = entry;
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
      status={whyAnother(entry, own?.model, shown?.model)}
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
          <Pickers {...{ entry, providers, settings, shown, whyOff, save }} />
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
      description="For a step of a drawing that names no model, and for a new chat in which you choose this agent."
    >
      {entries.map((entry) => (
        <AgentDefaultRow key={entry.instanceId} {...{ entry, entries, providers }} />
      ))}
    </SettingsSection>
  );
}

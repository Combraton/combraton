// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
import type {
  EnvironmentId,
  ModelSelection,
  ProviderInstanceId,
  ServerProvider,
  UnifiedSettings,
} from "@combraton-base/contracts";
import { createModelSelection, pickModelSelection } from "@combraton-base/shared/model";

import { ProviderModelPicker } from "../components/chat/ProviderModelPicker";
import { TraitsPicker } from "../components/chat/TraitsPicker";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME } from "../components/settings/settingsLayout";
import { getCustomModelOptionsByInstance } from "../modelSelection";
import type { ProviderInstanceEntry } from "../providerInstances";

interface PickersProps {
  readonly entry: ProviderInstanceEntry;
  readonly providers: readonly ServerProvider[];
  readonly settings: UnifiedSettings;
  readonly environmentId: EnvironmentId | null;
  readonly shown: ModelSelection;
  /** Why a model cannot be chosen, or `null`. */
  readonly whyOff: (instanceId: ProviderInstanceId, model: string) => string | null;
  readonly save: (value: ModelSelection) => void;
}

/** The choice of a model of one agent, and of an effort that this model offers. `shown` is chosen now. */
export function AgentDefaultPickers(props: PickersProps) {
  const { entry, providers, settings, environmentId, shown, whyOff, save } = props;
  const { instanceId } = entry;
  const { model, options = [] } = shown;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      <ProviderModelPicker
        environmentId={environmentId}
        activeInstanceId={instanceId}
        model={model}
        lockedProvider={null}
        instanceEntries={[entry]}
        modelOptionsByInstance={getCustomModelOptionsByInstance(
          settings,
          providers,
          instanceId,
          model,
        )}
        triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
        triggerAriaLabel={`Default model for ${entry.displayName}`}
        getModelDisabledReason={whyOff}
        onInstanceModelChange={(_, next) => save(pickModelSelection(shown, instanceId, next))}
      />
      <TraitsPicker
        provider={entry.driverKind}
        models={entry.models}
        model={model}
        modelOptions={options}
        allowPromptInjectedEffort={false}
        triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
        onModelOptionsChange={(chosen) => save(createModelSelection(instanceId, model, chosen))}
      />
    </div>
  );
}

import { thrownErrorMessage } from "@combraton-base/client-runtime/errors";
import { squashAtomCommandFailure } from "@combraton-base/client-runtime/state/runtime";
import {
  type EnvironmentId,
  instanceOfAgent,
  miniMaxInstance,
  type ProviderInstanceConfig,
  type ProviderInstanceId,
} from "@combraton-base/contracts";
import { useAtomValue } from "@effect/atom-react";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import { usePersistEnvironmentProviderInstanceMutation } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { Button } from "../ui/button";
import { MiniMaxMark } from "./MiniMaxMark";
import { nextProviderEnvironmentWithFieldValue } from "./ProviderInstanceCard";
import { SecretInput } from "./SecretInput";
import { SettingsRow } from "./settingsLayout";

/**
 * The folder of MiniMax's own Claude Code, beside the settings of the server at `settingsFile`.
 * `null` when the server does not say where that is: then MiniMax would share a folder with Claude.
 */
export function miniMaxFolderBeside(settingsFile: string | undefined): string | null {
  const found = /^(.+[\\/])[^\\/]+$/.exec(settingsFile ?? "");
  return found === null ? null : `${found[1]}minimax`;
}

/** The field for the MiniMax key with its button. `save` gives a sentence when it did not work. */
function MiniMaxKeyField({
  has,
  button,
  save,
}: {
  readonly has: boolean;
  readonly button: string;
  readonly save: (key: string) => Promise<string | null>;
}) {
  const gt = useGT();
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    setSaving(true);
    const failed = await save(key.trim());
    setProblem(failed);
    if (failed === null) setKey("");
    setSaving(false);
  };
  return (
    <form
      className="grid w-full gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (key.trim() !== "" && !saving) void submit();
      }}
    >
      <div className="flex w-full items-center gap-2">
        <SecretInput
          size="sm"
          className="min-w-0 flex-1 @min-[32rem]/settings-row:w-64"
          aria-label={gt`MiniMax key`}
          placeholder={gt`Paste your MiniMax key`}
          configured={has}
          value={key}
          disabled={saving}
          onChange={(event) => setKey(event.target.value)}
        />
        <Button type="submit" size="sm" disabled={saving || key.trim() === ""}>
          {button}
        </Button>
      </div>
      {/* In a row of the settings a longer line would leave no room for the name of the row. */}
      <p className="text-xs text-muted-foreground @min-[32rem]/settings-row:max-w-80">
        <T>Use MiniMax only in projects you trust: a program in the project could read the key.</T>
      </p>
      {problem === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}

/** "Add MiniMax": a person enters the key of their subscription once, and MiniMax can work. */
export function AddMiniMax({
  environmentId,
  onAdded,
}: {
  readonly environmentId: EnvironmentId;
  readonly onAdded: (instanceId: ProviderInstanceId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const folder = useAtomValue(serverEnvironment.configValueAtom(environmentId), (config) =>
    miniMaxFolderBeside(config?.keybindingsConfigPath),
  );
  if (folder === null) return null;
  const add = async (key: string) => {
    const result = await persist({
      operation: "create",
      instanceId: instanceOfAgent.minimax,
      instance: miniMaxInstance(key, folder),
    });
    if (result._tag === "Success") {
      onAdded(instanceOfAgent.minimax);
      return null;
    }
    const error = squashAtomCommandFailure(result);
    return thrownErrorMessage(error, m) ?? gt`The key could not be saved. Try again.`;
  };
  return (
    <SettingsRow
      title={<MiniMaxTitle />}
      description={gt`Use your MiniMax subscription. The key is under Plan Details at platform.minimax.io.`}
      control={<MiniMaxKeyField has={false} button={gt`Add MiniMax`} save={add} />}
    />
  );
}

function MiniMaxTitle() {
  return (
    <span className="flex items-center gap-2">
      <MiniMaxMark aria-hidden className="size-4" />
      <T>MiniMax</T>
    </span>
  );
}

/** In place of "Add MiniMax" when the person gave its name to another agent, which stays as it is. */
export function MiniMaxNameTaken() {
  const gt = useGT();
  return (
    <SettingsRow
      title={<MiniMaxTitle />}
      description={gt`Another of your agents has the instance ID “minimax”: add it again under another ID and delete the old one, then you can add MiniMax here.`}
    />
  );
}

/** The key on MiniMax's own card, where a person replaces one that no longer works. */
export function ChangeMiniMaxKey({
  instance,
  onUpdate,
}: {
  readonly instance: ProviderInstanceConfig;
  readonly onUpdate: (next: ProviderInstanceConfig) => Promise<boolean>;
}) {
  const gt = useGT();
  const field = { name: "ANTHROPIC_AUTH_TOKEN", label: gt`MiniMax key`, sensitive: true };
  const has = instance.environment?.some(({ name }) => name === field.name) ?? false;
  const save = async (key: string) => {
    const environment = nextProviderEnvironmentWithFieldValue(instance.environment, field, key);
    const saved = await onUpdate({ ...instance, environment });
    return saved ? null : gt`The key could not be saved. Try again.`;
  };
  return (
    <SettingsRow
      title={gt`MiniMax key`}
      description={gt`Your Claude login is never used for MiniMax.`}
      control={<MiniMaxKeyField has={has} button={gt`Save key`} save={save} />}
    />
  );
}

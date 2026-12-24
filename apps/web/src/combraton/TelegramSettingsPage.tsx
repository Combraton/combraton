import { CallsContext } from "@combraton/web";

import { TelegramSettings } from "../../../../combraton/web/src/telegram/telegram-settings";
import { useSettingsScope } from "../components/settings/SettingsScopeContext";
import { SettingsPageContainer } from "../components/settings/settingsLayout";
import { callsFor } from "./calls";

/** Our Telegram page in the app's settings, for the server that is chosen there. */
export function TelegramSettingsPage() {
  const environmentId = useSettingsScope().environment?.environmentId;
  return (
    <SettingsPageContainer>
      {environmentId === undefined ? null : (
        <CallsContext key={environmentId} value={callsFor(environmentId)}>
          <div id="telegram" className="px-3 sm:px-4">
            <TelegramSettings />
          </div>
        </CallsContext>
      )}
    </SettingsPageContainer>
  );
}

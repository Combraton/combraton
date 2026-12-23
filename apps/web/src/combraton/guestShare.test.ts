import { EnvironmentId } from "@combraton-base/contracts";
import { AtomRegistry } from "effect/reactivity";
import { assert, it } from "vite-plus/test";

import { canShareWithGuestAtom } from "../components/chat/guestShareAvailability";
import { environmentPresentations } from "../state/presentation";
import { serverEnvironment } from "../state/server";

it("never offers to share with a guest, who could only arrive through Connect", () => {
  const environmentId = EnvironmentId.make("this-computer");
  // Everything else that sharing asks for: the permission, the setting and no managed policy.
  const serverConfig = { settings: { guestSharingEnabled: true }, managedPolicy: undefined };
  const registry = AtomRegistry.make({
    initialValues: [
      [serverEnvironment.createGuestShare.permissionAtom(environmentId), true],
      [environmentPresentations.serverConfigsAtom, new Map([[environmentId, serverConfig]])],
    ],
  });
  assert.isFalse(registry.get(canShareWithGuestAtom(environmentId)));
});

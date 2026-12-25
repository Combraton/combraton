// With which messages a new person starts, and that a switch which was turned off stays off.
import { ClientSettingsSchema } from "@combraton-base/contracts/settings";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

const read = Schema.decodeUnknownSync(ClientSettingsSchema);
const save = Schema.encodeSync(ClientSettingsSchema);

it("begins with the small messages on, and those of the system off", () => {
  expect(read({})).toMatchObject({ inAppNotificationsEnabled: true, notificationMode: "off" });
});

it("keeps them off for a person who turned them off", () => {
  const saved = save({ ...read({}), inAppNotificationsEnabled: false });
  expect(read(saved).inAppNotificationsEnabled).toBe(false);
});

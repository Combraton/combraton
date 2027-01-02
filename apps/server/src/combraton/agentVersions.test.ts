// Which versions of an agent fit this app. The list counts in the versions of T3 Code, and the built
// app has our own number in its `package.json`.
import { ProviderDriverKind } from "@combraton-base/contracts";
import { expect, it, vi } from "vite-plus/test";

import { BUNDLED_MODEL_MANIFEST, providerCompatibility } from "../provider/ModelManifest.ts";

// As `vite.config.ts` writes it into the built server.
// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- only the build replaces this file, and the source alone hides the mistake
vi.mock("../../package.json", () => ({ default: { name: "combraton", version: "0.1.0" } }));

const rated = (version: string) =>
  providerCompatibility(BUNDLED_MODEL_MANIFEST, ProviderDriverKind.make("antigravity"), version);

it.each([
  ["1.4.5", "broken"],
  ["1.5.22", "supported"],
])("calls version %s of Gemini's program %s in the built app", (version, status) => {
  expect(rated(version)).toMatchObject({ status, recommendedRange: ">=1.5.22 <2" });
});

// The person's default for one agent, as they choose it in the settings.
import "../index.css";

import { RegistryProvider } from "@effect/atom-react";
import {
  DEFAULT_UNIFIED_SETTINGS,
  type ModelSelection,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { providerInstanceEntriesFor } from "../providerInstances";
import { AgentDefaultPickers } from "./AgentDefaultPickers";

const model = (slug: string, name: string, levels: readonly string[]) => ({
  slug,
  name,
  isCustom: false,
  capabilities: {
    optionDescriptors:
      levels.length === 0
        ? []
        : [
            {
              id: "reasoningEffort",
              label: "Reasoning",
              type: "select" as const,
              options: levels.map((label) => ({
                id: label.toLowerCase(),
                label,
                ...(label === "Medium" ? { isDefault: true } : {}),
              })),
            },
          ],
  },
});
const codex: ServerProvider = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-28T10:00:00.000Z",
  models: [
    model("gpt-6-sol", "GPT-6 Sol", ["Low", "Medium", "High"]),
    model("gpt-6-luna", "GPT-6 Luna", ["Low", "Medium"]),
    model("gpt-old", "GPT Old", []),
  ],
  slashCommands: [],
  skills: [],
};

const saved: ModelSelection[] = [];

function Row({ first }: { readonly first: string }) {
  const start: ModelSelection = { instanceId: codex.instanceId, model: first };
  const [shown, setShown] = useState(start);
  const [entry] = providerInstanceEntriesFor([codex], DEFAULT_UNIFIED_SETTINGS, null);
  if (entry === undefined) return null;
  const save = (value: ModelSelection) => {
    saved.push(value);
    setShown(value);
  };
  return (
    <AgentDefaultPickers
      {...{ entry, shown, save }}
      providers={[codex]}
      settings={DEFAULT_UNIFIED_SETTINGS}
      environmentId={null}
      whyOff={() => null}
    />
  );
}
const show = (first: string) => {
  saved.length = 0;
  return render(
    <RegistryProvider>
      <Row first={first} />
    </RegistryProvider>,
  );
};
const effort = (name: RegExp) => page.getByRole("button", { name });

it("offers only the levels of the model, and saves the chosen one with it", async () => {
  await using _screen = await show("gpt-6-sol");
  await effort(/^Medium/).click();
  const levels = page.getByRole("menuitemradio");
  await expect.element(levels.first()).toBeVisible();
  expect(levels.elements().map(({ textContent }) => textContent)).toEqual([
    "Low",
    "MediumDefault",
    "High",
  ]);
  await levels.nth(2).click();
  await expect
    .poll(() => saved)
    .toEqual([
      {
        instanceId: "codex",
        model: "gpt-6-sol",
        options: [{ id: "reasoningEffort", value: "high" }],
      },
    ]);
  await expect.element(effort(/^High/)).toBeVisible();
});

it("offers no effort for a model whose levels nobody knows", async () => {
  await using _screen = await show("gpt-old");
  await expect.element(page.getByRole("button", { name: "Default model for Codex" })).toBeVisible();
  expect(page.getByRole("button").elements()).toHaveLength(1);
  expect(saved).toEqual([]);
});

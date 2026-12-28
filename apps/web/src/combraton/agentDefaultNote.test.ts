// The sentence below an agent in "Default for each agent".
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderOptionSelection,
  type ServerProvider,
} from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { agentDefaultNote } from "./agentDefaultNote";

const claude: ServerProvider = {
  instanceId: ProviderInstanceId.make("claudeAgent"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version: "2.1.355",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-28T10:00:00.000Z",
  models: ["claude-opus-5-6", "claude-opus-4-7"].map((slug) => ({
    slug,
    name: slug,
    isCustom: false,
    capabilities: {
      optionDescriptors:
        slug === "claude-opus-5-6"
          ? [{ id: "ultracode", label: "Ultracode", type: "boolean" as const }]
          : [],
    },
  })),
  slashCommands: [],
  skills: [],
};
const chosen = (model: string, options: readonly ProviderOptionSelection[] = []) => ({
  instanceId: claude.instanceId,
  model,
  options,
});
const ultracode = [{ id: "ultracode", value: true }];

describe("the note below the default of an agent", () => {
  it("says what Ultracode does to the steps, while it is on", () => {
    expect(agentDefaultNote(claude, undefined, chosen("claude-opus-5-6", ultracode))).toBe(
      "Ultracode is on: each step that names no model can start many agents at once.",
    );
  });

  it("says nothing when all is as chosen, or when the model does not have Ultracode", () => {
    const own = chosen("claude-opus-4-7", ultracode);
    expect(agentDefaultNote(claude, own.model, own)).toBeNull();
    expect(agentDefaultNote(claude, undefined, null)).toBeNull();
  });

  it("says first why another model is used than the chosen one", () => {
    const shown = chosen("claude-opus-5-6", ultracode);
    expect(agentDefaultNote(claude, "claude-opus-4-7", shown)).toBe(
      "Claude Opus 4.7 is hidden or not offered now, so this one is used. Ultracode is on: each step that names no model can start many agents at once.",
    );
  });
});

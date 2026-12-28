import {
  DEFAULT_SERVER_SETTINGS,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  ServerSettings,
} from "@combraton-base/contracts";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { applyServerSettingsPatch } from "./serverSettings.ts";
import { defaultOfAgent, usualModel } from "./usualModel.ts";

const agent = (id: string, models: readonly string[], more: Partial<ServerProvider> = {}) =>
  ({
    instanceId: ProviderInstanceId.make(id),
    driver: ProviderDriverKind.make(id),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-12-28T10:00:00.000Z",
    models: models.map((slug, index) => ({
      slug,
      name: slug,
      isCustom: false,
      ...(index === 0 ? { isDefault: true } : {}),
      capabilities: null,
    })),
    slashCommands: [],
    skills: [],
    ...more,
  }) satisfies ServerProvider;

const claude = agent("claudeAgent", ["claude-opus-5-6", "claude-opus-5-5"]);
const codex = agent("codex", ["gpt-6.3-astra", "gpt-6-luna"]);
const project = ProjectId.make("project-1");

// As the file of the settings has it.
const settings = Schema.decodeSync(Schema.fromJsonString(ServerSettings));
const today = `"defaultModelSelection":{"instanceId":"claudeAgent","model":"claude-opus-5-5","options":[{"id":"effort","value":"high"}]}`;
const forCodex = `"defaultModelSelectionByAgent":{"codex":{"instanceId":"codex","model":"gpt-6-luna","options":[{"id":"reasoningEffort","value":"low"}]}}`;
const luna = {
  instanceId: "codex",
  model: "gpt-6-luna",
  options: [{ id: "reasoningEffort", value: "low" }],
};
const opus = {
  instanceId: "claudeAgent",
  model: "claude-opus-5-5",
  options: [{ id: "effort", value: "high" }],
};

describe("the model that an agent uses when nobody picks one", () => {
  it("stays the default that a person had before there was one for each agent", () => {
    const saved = settings(`{${today}}`);
    expect(saved.defaultModelSelectionByAgent).toEqual({});
    expect(usualModel(claude, saved, project, null)).toEqual(opus);
    expect(usualModel(codex, saved, project, null)).toEqual({
      instanceId: "codex",
      model: "gpt-6.3-astra",
    });
  });

  it("is the default of the agent, while the general one is of another agent", () => {
    const saved = settings(`{${today},${forCodex}}`);
    expect(usualModel(codex, saved, project, null)).toEqual(luna);
    expect(usualModel(claude, saved, project, null)).toEqual(opus);
  });

  it("is the default of the agent before the general one, and that of the project before both", () => {
    const own = `"defaultModelSelectionByAgent":{"claudeAgent":{"instanceId":"claudeAgent","model":"claude-opus-5-6"}}`;
    const saved = settings(`{${today},${own}}`);
    expect(usualModel(claude, saved, project, null)?.model).toBe("claude-opus-5-6");
    const ofProject = settings(
      `{${today},${own},"projectSettingsOverrides":{"project-1":{${today}}}}`,
    );
    expect(usualModel(claude, ofProject, project, null)).toEqual(opus);
    expect(usualModel(claude, ofProject, null, null)?.model).toBe("claude-opus-5-6");
  });

  it("is not a default that the agent no longer has or that the person hid", () => {
    const saved = settings(`{${forCodex}}`);
    const usual = { instanceId: "codex", model: "gpt-6.3-astra" };
    expect(usualModel(agent("codex", ["gpt-6.3-astra"]), saved, project, null)).toEqual(usual);
    const hidden = settings(
      `{${forCodex},"providerModelPreferences":{"codex":{"hiddenModels":["gpt-6-luna"],"modelOrder":[]}}}`,
    );
    expect(usualModel(codex, hidden, project, null)).toEqual(usual);
  });

  it("stays while the list of the agent is not known", () => {
    const saved = settings(`{${forCodex}}`);
    expect(defaultOfAgent(agent("codex", []), saved)).toEqual(luna);
    const some = agent("codex", ["gpt-6.3-astra"], { modelsIncomplete: true });
    expect(defaultOfAgent(some, saved)).toEqual(luna);
  });
});

describe("saving the default of one agent", () => {
  const codexId = ProviderInstanceId.make("codex");
  const claudeId = ProviderInstanceId.make("claudeAgent");

  it("replaces only that one, whole, and takes it away", () => {
    const first = applyServerSettingsPatch(settings(`{${today},${forCodex}}`), {
      defaultModelSelectionByAgent: {
        [claudeId]: { instanceId: claudeId, model: "claude-opus-5-6" },
      },
    });
    expect(first.defaultModelSelectionByAgent).toEqual({
      claudeAgent: { instanceId: "claudeAgent", model: "claude-opus-5-6" },
      codex: luna,
    });
    // A new model does not keep the effort of the one before.
    const second = applyServerSettingsPatch(first, {
      defaultModelSelectionByAgent: { [codexId]: { instanceId: codexId, model: "gpt-6.3-astra" } },
    });
    expect(second.defaultModelSelectionByAgent[codexId]).toEqual({
      instanceId: "codex",
      model: "gpt-6.3-astra",
    });
    const last = applyServerSettingsPatch(second, {
      defaultModelSelectionByAgent: { [codexId]: null, [claudeId]: null },
    });
    expect(last.defaultModelSelectionByAgent).toEqual({});
    expect(last.defaultModelSelection).toEqual(opus);
  });

  it("is empty at first", () => {
    expect(DEFAULT_SERVER_SETTINGS.defaultModelSelectionByAgent).toEqual({});
  });
});

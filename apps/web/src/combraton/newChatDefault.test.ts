import {
  DEFAULT_SERVER_SETTINGS,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { resolveProjectDefaultProviderModelSelection } from "../providerInstances";
import { defaultOfNewChat } from "./newChatDefault";

const claude = ProviderInstanceId.make("claudeAgent");
const codex = ProviderInstanceId.make("codex");
const project = ProjectId.make("project-1");
const provider = (instanceId: ProviderInstanceId, models: readonly string[]): ServerProvider => ({
  instanceId,
  driver: ProviderDriverKind.make(instanceId),
  enabled: true,
  installed: true,
  version: null,
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-28T10:00:00.000Z",
  models: models.map((slug) => ({ slug, name: slug, isCustom: false, capabilities: null })),
  slashCommands: [],
  skills: [],
});
const providers = [
  provider(claude, ["claude-opus-5-6", "claude-sonnet-5-6"]),
  provider(codex, ["gpt-6.3-astra", "gpt-6-luna"]),
];
const sonnet = { instanceId: claude, model: "claude-sonnet-5-6" };
const luna = {
  instanceId: codex,
  model: "gpt-6-luna",
  options: [{ id: "reasoningEffort", value: "low" }],
};
const settings = {
  ...DEFAULT_SERVER_SETTINGS,
  defaultModelSelectionByAgent: { [claude]: sonnet, [codex]: luna },
};

describe("what a new chat starts with", () => {
  it("is the default of the agent of the last chat", () => {
    expect(defaultOfNewChat(providers, settings, project, codex)).toEqual(luna);
    expect(defaultOfNewChat(providers, settings, project, claude)).toEqual(sonnet);
  });

  it("is the default of the first agent that works, when there was no chat yet", () => {
    expect(defaultOfNewChat(providers, settings, project, null)).toEqual(sonnet);
    expect(resolveProjectDefaultProviderModelSelection(providers, settings, project)).toEqual(
      sonnet,
    );
  });

  it("is as before when the person chose none", () => {
    expect(defaultOfNewChat(providers, DEFAULT_SERVER_SETTINGS, project, codex)).toBeNull();
    expect(defaultOfNewChat(providers, DEFAULT_SERVER_SETTINGS, project, null)).toBeNull();
    expect(defaultOfNewChat([], settings, project, codex)).toBeNull();
  });
});

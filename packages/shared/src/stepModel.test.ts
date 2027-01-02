import {
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ServerProvider,
  ServerSettings,
} from "@combraton-base/contracts";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { effortsOf, modelOfStep, usualEffortOf, worksWithOf } from "./stepModel.ts";

// As the lists of the providers have them: the name of the option differs, and not every value is a level.
const option = (id: string, levels: string, more = {}): ProviderOptionDescriptor => ({
  id,
  label: "Reasoning",
  type: "select",
  options: levels.split(" ").map((level) => ({ id: level, label: level.toUpperCase() })),
  ...more,
});
const ofClaude = option("effort", "low medium high ultrathink");
const ofCodex = option("reasoningEffort", "low medium high ultra", { currentValue: "medium" });
const ofGemini = option("thinking", "default low high", { role: "reasoning" });

const provider = (
  id: string,
  driver: string,
  models: Readonly<Record<string, readonly ProviderOptionDescriptor[]>>,
): ServerProvider => ({
  instanceId: ProviderInstanceId.make(id),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-28T10:00:00.000Z",
  models: Object.entries(models).map(([slug, optionDescriptors]) => ({
    slug,
    name: slug,
    isCustom: false,
    capabilities: { optionDescriptors },
  })),
  slashCommands: [],
  skills: [],
});
const claude = provider("claudeAgent", "claudeAgent", {
  "claude-opus-5-6": [ofClaude],
  "claude-opus-5-5": [ofClaude],
});
const codex = provider("codex", "codex", { "gpt-6-luna": [ofCodex], "gpt-old": [] });
const gemini = provider("antigravity", "antigravity", {
  "gemini-4-neon": [ofGemini],
  "gemini-4-argon": [],
});

const settingsOf = Schema.decodeSync(Schema.fromJsonString(ServerSettings));
const none = settingsOf("{}");
// Saved by the app of today.
const opusHigh = settingsOf(
  `{"defaultModelSelection":{"instanceId":"claudeAgent","model":"claude-opus-5-5","options":[{"id":"effort","value":"high"}]}}`,
);
const start = (
  agent: ServerProvider,
  how: { readonly model?: string; readonly effort?: string },
  settings = none,
) => modelOfStep(agent, settings, ProjectId.make("project-1"), null, how);

describe("what the page may say that a step works with", () => {
  const fast = settingsOf(
    `{"defaultModelSelection":{"instanceId":"claudeAgent","model":"claude-opus-5-5","options":[{"id":"effort","value":"max"},{"id":"fastMode","value":true}]}}`,
  );
  const says = (...how: Parameters<typeof start>) => {
    const choice = start(...how);
    return choice && worksWithOf(how[0], choice);
  };
  const quick: ProviderOptionDescriptor = { id: "fastMode", label: "Fast", type: "boolean" };
  const claudeFast = provider("claudeAgent", "claudeAgent", {
    "claude-opus-5-5": [ofClaude, quick],
  });

  it("is the level that is sent, and none that is left out", () => {
    expect(says(codex, { model: "gpt-6-luna", effort: "low" })).toEqual({
      model: "gpt-6-luna",
      effort: "low",
    });
    expect(says(codex, { model: "gpt-6-luna", effort: "max" })).toEqual({ model: "gpt-6-luna" });
    expect(says(gemini, { model: "gemini-4-argon", effort: "high" })).toEqual({
      model: "gemini-4-argon",
    });
    // The person's own default has a level that this model does not offer any more.
    expect(says(claude, {}, fast)).toEqual({ model: "claude-opus-5-5" });
  });

  it("is fast when their default is, where the model can be", () => {
    expect(says(claudeFast, {}, fast)).toEqual({ model: "claude-opus-5-5", fast: true });
    expect(says(claudeFast, { model: "claude-opus-5-5" }, fast)).toEqual({
      model: "claude-opus-5-5",
    });
  });

  it("is Ultracode when their default is, and not for a step with a model of its own", () => {
    const toggle: ProviderOptionDescriptor = {
      id: "ultracode",
      label: "Ultracode",
      type: "boolean",
    };
    const levels = option("effort", "low medium high xhigh");
    const ultra = provider("claudeAgent", "claudeAgent", { "claude-opus-5-5": [levels, toggle] });
    const on = (options: string) =>
      settingsOf(
        `{"defaultModelSelection":{"instanceId":"claudeAgent","model":"claude-opus-5-5","options":[${options}]}}`,
      );
    const now = on(`{"id":"effort","value":"low"},{"id":"ultracode","value":true}`);
    const model = "claude-opus-5-5";
    expect(says(ultra, {}, now)).toEqual({ model, effort: "low", ultracode: true });
    expect(says(ultra, { model }, now)).toEqual({ model, effort: "low" });
    // An app from before saved it as a level, which means Extra High.
    const old = on(`{"id":"effort","value":"ultracode"}`);
    expect(says(ultra, {}, old)).toEqual({ model, effort: "xhigh", ultracode: true });
    expect(says(ultra, { model }, old)).toEqual({ model, effort: "xhigh" });
    // This model does not have it, so nothing of it is sent.
    expect(says(claude, {}, now)).toEqual({ model, effort: "low" });
  });

  it("is no model while Antigravity chooses it", () => {
    const choice = { instanceId: gemini.instanceId, model: "antigravity-default" };
    expect(worksWithOf(gemini, choice)).toEqual({});
  });
});

describe("the levels that a model offers", () => {
  it("are those of its provider, without the values that are no level", () => {
    const levels = [ofClaude, ofCodex, ofGemini].map((one) =>
      effortsOf({ capabilities: { optionDescriptors: [one] } })?.map(({ effort }) => effort),
    );
    expect(levels).toEqual([
      ["low", "medium", "high"],
      ["low", "medium", "high", "ultra"],
      ["low", "high"],
    ]);
  });

  it("are missing when nobody knows them", () => {
    expect(effortsOf({ capabilities: null })).toBeUndefined();
    const other = option("contextWindow", "200k 1m");
    expect(effortsOf({ capabilities: { optionDescriptors: [other] } })).toBeUndefined();
  });

  it("have a usual one where the provider says it", () => {
    expect(usualEffortOf(codex, "gpt-6-luna")).toBe("medium");
    expect(usualEffortOf(claude, "claude-opus-5-6")).toBeNull();
  });
});

describe("the model and the effort of a step", () => {
  it("are sent by the name that each provider has for it", () => {
    expect(start(claude, { model: "claude-opus-5-6", effort: "high" })).toEqual({
      instanceId: "claudeAgent",
      model: "claude-opus-5-6",
      options: [{ id: "effort", value: "high" }],
    });
    expect(start(codex, { model: "gpt-6-luna", effort: "high" })?.options).toEqual([
      { id: "reasoningEffort", value: "high" },
    ]);
    expect(start(gemini, { model: "gemini-4-neon", effort: "high" })?.options).toEqual([
      { id: "thinking", value: "high" },
    ]);
  });

  it("have no effort when nobody chose one", () => {
    const luna = { instanceId: "codex", model: "gpt-6-luna" };
    expect(start(codex, { model: "gpt-6-luna" })).toEqual(luna);
    expect(start(codex, {})).toEqual(luna);
  });

  it("leave out a level that the model does not offer", () => {
    expect(start(claude, { model: "claude-opus-5-6", effort: "ultra" })?.options).toBeUndefined();
  });

  it("send a level where the levels are not known, but not to a program without a name for it", () => {
    expect(start(codex, { model: "gpt-old", effort: "high" })?.options).toEqual([
      { id: "reasoningEffort", value: "high" },
    ]);
    expect(start(gemini, { model: "gemini-4-argon", effort: "high" })?.options).toBeUndefined();
  });

  it("take the person's own effort only for the very model of their default", () => {
    const high = [{ id: "effort", value: "high" }];
    expect(start(claude, {}, opusHigh)).toMatchObject({ model: "claude-opus-5-5", options: high });
    expect(start(claude, { model: "claude-opus-5-5" }, opusHigh)?.options).toEqual(high);
    expect(start(claude, { model: "claude-opus-5-6" }, opusHigh)?.options).toBeUndefined();
  });

  it("take the effort of the step before that of the person", () => {
    for (const how of [{ effort: "low" }, { model: "claude-opus-5-5", effort: "low" }]) {
      expect(start(claude, how, opusHigh)).toEqual({
        instanceId: "claudeAgent",
        model: "claude-opus-5-5",
        options: [{ id: "effort", value: "low" }],
      });
    }
  });
});

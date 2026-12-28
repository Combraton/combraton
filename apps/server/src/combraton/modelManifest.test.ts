// The list of models that comes with the app. Apps that are out there read the same file from our
// `main` within an hour, so it must stay readable for them, and a mistake in it reaches everybody.
import { modelName } from "@combraton/drawing";
import {
  DEFAULT_SERVER_SETTINGS,
  type ModelSelection,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { usualEffortOf } from "@combraton-base/shared/stepModel";
import { usualModel } from "@combraton-base/shared/usualModel";
import { describe, expect, it } from "@effect/vitest";

import { makeClaudeQueryOptions } from "../orchestration-v2/Adapters/ClaudeAdapter.ts";
import {
  BUNDLED_CLAUDE_MODEL_CATALOG,
  formatClaudeVersionUpgradeMessage,
  resolveClaudeModelsForVersion,
} from "../provider/ClaudeModelCatalog.ts";
import { buildAntigravityModelsFromSession } from "../provider/AntigravityProvider.ts";
import manifest from "../provider/model-manifest.json" with { type: "json" };

const claude = manifest.providers.claudeAgent;
const lists = Object.entries(manifest.providers);
const fieldsOf = (things: readonly object[]) =>
  [...new Set(things.flatMap((thing) => Object.keys(thing)))].toSorted();

const projectId = ProjectId.make("project-1");
/** Claude Code as the app sees it in this version. */
const claudeOf = (version: string): ServerProvider => ({
  instanceId: ProviderInstanceId.make("claudeAgent"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version,
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-28T10:00:00.000Z",
  models: resolveClaudeModelsForVersion(BUNDLED_CLAUDE_MODEL_CATALOG, version),
  slashCommands: [],
  skills: [],
});
const usualIn = (version: string, defaultModelSelection: ModelSelection | null = null) =>
  usualModel(claudeOf(version), DEFAULT_SERVER_SETTINGS, projectId, { defaultModelSelection });

describe("the list of models", () => {
  it("has only the fields that released apps know", () => {
    expect(fieldsOf([manifest])).toEqual([
      "compatibility",
      "currentModels",
      "providers",
      "updatedAt",
      "version",
    ]);
    expect(manifest.version).toBe(1);
    const known = ["adapter", "aliases", "name", "profile", "releasedAt", "slug", "status"];
    for (const [, { models }] of lists) {
      expect(known).toEqual(expect.arrayContaining(fieldsOf(models)));
    }
    expect(fieldsOf(Object.values(claude.profiles))).toEqual(["adapter", "capabilities"]);
  });

  it("names each model once, with a profile that exists", () => {
    for (const [, { models, defaults }] of lists) {
      const slugs = models.map(({ slug }) => slug);
      expect(new Set(slugs).size).toBe(slugs.length);
      expect(slugs).toContain(defaults.chat);
    }
    const profiles = Object.keys(claude.profiles);
    for (const { profile } of claude.models) expect(profiles).toContain(profile);
    const names = claude.models.flatMap(({ slug, aliases = [] }) => [slug, ...aliases]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("has the same names as those that are made from an id", () => {
    const other = lists.flatMap(([, { models }]) =>
      models.filter(({ slug, name }) => modelName(slug) !== name).map(({ slug }) => slug),
    );
    // Google calls this one by another name than its id.
    expect(other).toEqual(["gemini-pro-agent"]);
  });
});

describe("the usual effort of each model of Claude", () => {
  it("is what Claude Code is started with when nobody chose one", () => {
    const { instanceId, models } = claudeOf("2.1.354");
    expect(models.length).toBeGreaterThan(10);
    for (const { slug: model } of models) {
      const { effort } = makeClaudeQueryOptions({
        modelSelection: { instanceId, model },
        nativeThreadId: "11111111-1111-4111-8111-111111111111",
        resume: false,
        cwd: "/",
      });
      expect([model, usualEffortOf(claudeOf("2.1.354"), model)]).toEqual([model, effort ?? null]);
    }
  });
});

describe("Claude Opus 5.6 and Claude Sonnet 5.6", () => {
  it("can think at five levels, medium is the usual one, and there is no fast mode", () => {
    const models = resolveClaudeModelsForVersion(BUNDLED_CLAUDE_MODEL_CATALOG, "2.1.354");
    for (const id of ["claude-opus-5-6", "claude-sonnet-5-6"]) {
      const options = models.find(({ slug }) => slug === id)?.capabilities?.optionDescriptors ?? [];
      expect(options.map((option) => option.id)).toEqual(["effort", "ultracode"]);
      const [effort] = options;
      expect(effort).toMatchObject({
        type: "select",
        options: [
          { id: "low" },
          { id: "medium", isDefault: true },
          { id: "high" },
          { id: "xhigh" },
          { id: "max" },
          { id: "ultrathink" },
        ],
      });
    }
  });

  it("are what the short names mean now", () => {
    const named = (short: string) =>
      claude.models.find(({ aliases }) => aliases?.includes(short))?.slug;
    expect(named("opus")).toBe("claude-opus-5-6");
    expect(named("sonnet")).toBe("claude-sonnet-5-6");
  });

  it("need Claude Code 2.1.354, and an older one works with a model that it has", () => {
    expect(usualIn("2.1.354")?.model).toBe("claude-opus-5-6");
    expect(claudeOf("2.1.353").models.map(({ slug }) => slug)).not.toContain("claude-opus-5-6");
    expect(usualIn("2.1.353")?.model).toBe("claude-opus-5-5");
    expect(formatClaudeVersionUpgradeMessage(BUNDLED_CLAUDE_MODEL_CATALOG, "2.1.353")).toBe(
      "Claude Code v2.1.353 is too old for Claude Opus 5.6. Upgrade to v2.1.354 or newer to access it.",
    );
  });

  it("leave an older Claude Code with the newest Opus that it knows, never with a dearer family", () => {
    for (const [version, model] of [
      ["2.1.283", "claude-opus-5-5"],
      ["2.1.279", "claude-opus-5"],
      ["2.1.250", "claude-opus-5"],
      ["2.1.200", "claude-opus-4-8"],
    ] as const) {
      expect([version, usualIn(version)?.model]).toEqual([version, model]);
      // A new chat takes the first one of the list.
      expect([version, claudeOf(version).models[0]?.slug]).toEqual([version, model]);
    }
  });

  it("do not take the place of what the person chose before", () => {
    const chosen: ModelSelection = {
      instanceId: ProviderInstanceId.make("claudeAgent"),
      model: "claude-opus-5-5",
      options: [{ id: "effort", value: "high" }],
    };
    expect(usualIn("2.1.354", chosen)).toEqual(chosen);
  });
});

describe("the usual Gemini model", () => {
  /**
   * Antigravity for an account that has these models, with the first of them as the one that
   * its program begins with. The app remembers our usual one, which only Enterprise has.
   */
  const usualFor = (...ids: readonly string[]) => {
    const models = buildAntigravityModelsFromSession(
      {
        configOptions: [
          {
            id: "model",
            name: "Model",
            category: "model",
            type: "select",
            currentValue: ids[0] ?? "",
            options: ids.map((value) => ({ value, name: value })),
          },
        ],
      },
      new Map(),
      { defaultModel: manifest.providers.antigravity.defaults.chat },
    );
    const gemini: ServerProvider = {
      ...claudeOf("2.1.354"),
      instanceId: ProviderInstanceId.make("antigravity"),
      driver: ProviderDriverKind.make("antigravity"),
      models,
    };
    return usualModel(gemini, DEFAULT_SERVER_SETTINGS, projectId, null)?.model;
  };

  it("is one that the account has, so a step without a choice does not fail", () => {
    expect(usualFor("gemini-4-neon", "gemini-3.8-flash-high")).toBe("gemini-3.8-flash-high");
    // Without Enterprise that one is not in the list of the program.
    expect(usualFor("gemini-helium", "gemini-4-hydrogen")).toBe("gemini-helium");
  });

  it("is left to the program while the app has seen no list", () => {
    expect(usualFor()).toBe("antigravity-default");
  });
});

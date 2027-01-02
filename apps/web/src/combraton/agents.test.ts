import {
  DEFAULT_SERVER_SETTINGS,
  isMiniMaxInstance,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { miniMaxFolderBeside } from "../components/settings/MiniMaxKey";
import { agentIn, readyAgentsIn, usualEffortIn, usualModelIn, worksWithIn } from "./agents";

const provider = (
  instanceId: string,
  driver: string,
  change: Partial<ServerProvider> = {},
): ServerProvider => ({
  instanceId: ProviderInstanceId.make(instanceId),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-24T10:00:00.000Z",
  models: [
    { slug: "claude-opus-5-5", name: "Opus", isCustom: false, capabilities: null },
    { slug: "MiniMax-M4[1m]", name: "MiniMax M4", isCustom: true, capabilities: null },
  ],
  slashCommands: [],
  skills: [],
  ...change,
});

const miniMax = { status: "authenticated", endpoint: "https://api.minimax.io" } as const;
const all = [
  provider("claude_work", "claudeAgent"),
  provider("claudeAgent", "claudeAgent"),
  provider("minimax", "claudeAgent", { auth: miniMax }),
  provider("antigravity", "antigravity"),
  provider("codex", "codex", { status: "error", auth: { status: "unauthenticated" } }),
];

describe("the agents a drawing may use", () => {
  it("are the ready ones, and MiniMax has only its own models", () => {
    const ready = readyAgentsIn(all);
    expect(ready.map(({ agent }) => agent)).toEqual(["claude", "minimax", "gemini"]);
    expect(ready[1]?.models).toEqual([{ model: "MiniMax-M4[1m]", name: "MiniMax M4" }]);
  });

  it("say when the list of their models is not whole", () => {
    const claude = provider("claudeAgent", "claudeAgent", { modelsIncomplete: true });
    expect(readyAgentsIn([claude])[0]?.modelsIncomplete).toBe(true);
    expect(readyAgentsIn(all).filter(({ modelsIncomplete }) => modelsIncomplete)).toEqual([]);
  });

  it("are known by their set-up agent, and a second account counts as the same agent", () => {
    expect(agentIn(all, "minimax")).toBe("minimax");
    expect(agentIn(all, "claude_work")).toBe("claude");
    expect(agentIn(all, "antigravity")).toBe("gemini");
    expect(agentIn(all, "nobody")).toBeNull();
  });
});

describe("the usual model of an agent", () => {
  const id = ProjectId.make("project-1");
  const claude = provider("claudeAgent", "claudeAgent", {
    models: [
      { slug: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", isCustom: false, capabilities: null },
      {
        slug: "claude-opus-5-6",
        name: "Claude Opus 5.6",
        isCustom: false,
        isDefault: true,
        capabilities: null,
      },
    ],
  });
  const usual = (model: string | null, providers = [claude]) => {
    const defaultModelSelection = model === null ? null : { instanceId: claude.instanceId, model };
    const project = { id, defaultModelSelection };
    return usualModelIn(providers, DEFAULT_SERVER_SETTINGS, project, "claude");
  };

  it("has the name from the list of the agent", () => {
    expect(usual(null)).toBe("Claude Opus 5.6");
  });

  it("is the one that the person chose for the project", () => {
    expect(usual("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(usual("a-model-of-their-own")).toBe("a-model-of-their-own");
  });

  it("is not known while the agent is not set up", () => {
    expect(usual(null, [])).toBeNull();
  });
});

describe("how hard an agent thinks", () => {
  const levels = ["low", "medium", "high"].map((level) => ({ id: level, label: level }));
  const descriptor = { id: "effort", label: "Reasoning", type: "select", options: levels } as const;
  const withLevels = (slug: string) => ({
    slug,
    name: slug,
    isCustom: false,
    capabilities: { optionDescriptors: [{ ...descriptor, currentValue: "medium" }] },
  });
  const claude = provider("claudeAgent", "claudeAgent", {
    models: [
      withLevels("claude-opus-5-6"),
      { slug: "claude-old", name: "Old", isCustom: false, capabilities: null },
    ],
  });
  const usual = (model: string | null, chosen?: string) => {
    const own = { instanceId: claude.instanceId, model: "claude-opus-5-6" };
    const options = [{ id: "effort", value: chosen ?? "" }];
    const defaultModelSelection = chosen === undefined ? own : { ...own, options };
    const project = { id: ProjectId.make("project-1"), defaultModelSelection };
    return usualEffortIn([claude], DEFAULT_SERVER_SETTINGS, project, "claude", model);
  };

  it("has the levels of each model, and none where nobody knows them", () => {
    const efforts = levels.map(({ id, label }) => ({ effort: id, name: label }));
    expect(readyAgentsIn([claude])[0]?.models).toEqual([
      { model: "claude-opus-5-6", name: "claude-opus-5-6", efforts },
      { model: "claude-old", name: "Old" },
    ]);
  });

  it("is what the provider says, unless the person has a default for this very model", () => {
    expect(usual(null)).toEqual({ model: "claude-opus-5-6", effort: "medium" });
    expect(usual(null, "high")).toEqual({ model: "claude-opus-5-6", effort: "high" });
    expect(usual("claude-opus-5-6", "high")).toMatchObject({ effort: "high" });
    expect(usual("claude-old", "high")).toEqual({ model: "claude-old", effort: null });
  });

  it("is named with the level that is sent in its place, and with fast when their default is", () => {
    const options = [
      { id: "effort", value: "max" },
      { id: "fastMode", value: true },
    ];
    const own = { instanceId: claude.instanceId, model: "claude-opus-5-6", options };
    const project = { id: ProjectId.make("project-1"), defaultModelSelection: own };
    const [first] = claude.models;
    const quick = { id: "fastMode", label: "Fast", type: "boolean" } as const;
    const optionDescriptors = [...(first?.capabilities?.optionDescriptors ?? []), quick];
    const models = claude.models.map((one) =>
      one === first ? { ...one, capabilities: { optionDescriptors } } : one,
    );
    const ask = [[{ ...claude, models }], DEFAULT_SERVER_SETTINGS, project] as const;
    expect(worksWithIn(...ask, { agent: "claude" })).toEqual({
      model: "claude-opus-5-6",
      effort: "medium",
      fast: true,
    });
    // The list of models names no level: the list of levels beside it does, and it is the same one.
    expect(usualModelIn(...ask, "claude")).toBe("Claude Opus 5.6, fast");
    const usualEffort = usualEffortIn(...ask, "claude", null);
    expect(usualEffort).toEqual({ model: "claude-opus-5-6", effort: "medium" });
  });

  it("is named with Ultracode when their default has it", () => {
    const own = { instanceId: claude.instanceId, model: "claude-opus-5-6" };
    const options = [{ id: "ultracode", value: true }];
    const project = {
      id: ProjectId.make("project-1"),
      defaultModelSelection: { ...own, options },
    };
    const toggle = { id: "ultracode", label: "Ultracode", type: "boolean" } as const;
    const models = claude.models.map((one) => ({
      ...one,
      capabilities: { optionDescriptors: [toggle] },
    }));
    const ask = [[{ ...claude, models }], DEFAULT_SERVER_SETTINGS, project] as const;
    expect(usualModelIn(...ask, "claude")).toBe("Claude Opus 5.6, Ultracode");
  });

  it("is not known while the agent is not set up", () => {
    const project = { id: ProjectId.make("project-1") };
    expect(usualEffortIn([], DEFAULT_SERVER_SETTINGS, project, "claude", null)).toBeNull();
  });
});

describe("an own agent with the name of MiniMax", () => {
  it.each([
    ["claudeAgent", "claude"],
    ["codex", "codex"],
  ] as const)("is what it is: %s", (driver, agent) => {
    const own = [provider("minimax", driver)];
    expect(agentIn(own, "minimax")).toBe(agent);
    expect(readyAgentsIn(own)).toEqual([]);
    expect(isMiniMaxInstance("minimax", { driver: ProviderDriverKind.make(driver) })).toBe(false);
  });
});

describe("the folder of MiniMax", () => {
  it.each([
    ["/home/a/.combraton/userdata/keybindings.json", "/home/a/.combraton/userdata/minimax"],
    ["C:\\data\\userdata\\keybindings.json", "C:\\data\\userdata\\minimax"],
    [undefined, null],
    ["keybindings.json", null],
  ])("beside %s", (file, folder) => {
    expect(miniMaxFolderBeside(file)).toBe(folder);
  });
});

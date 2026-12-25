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
import { agentIn, readyAgentsIn, usualModelIn } from "./agents";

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

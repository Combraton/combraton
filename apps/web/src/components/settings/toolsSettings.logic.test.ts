import {
  suggestMcpServerName,
  type AgentMcpServer,
  type McpServerConfig,
} from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { isAgentMcpServerInCombraton } from "./toolsSettings.logic";

const transport = { type: "http", url: "https://tracker.example/mcp", headers: [] } as const;
const agentServer = (name: string): AgentMcpServer => ({
  name,
  transport,
  valuesToEnter: [],
  dropped: [],
  sources: [],
});
const saved: McpServerConfig = { enabled: true, transport };

describe("isAgentMcpServerInCombraton", () => {
  it("recognizes the numbered name an import picks for a long or reserved name", () => {
    for (const [name, taken] of [
      ["a".repeat(60), new Set(["a".repeat(48)])],
      ["combraton", new Set(["combraton-2"])],
    ] as const) {
      const server = agentServer(name);
      const imported = suggestMcpServerName(name, taken);
      expect(isAgentMcpServerInCombraton(server, { [imported]: saved })).toBe(true);
      expect(
        isAgentMcpServerInCombraton(server, {
          [imported]: { ...saved, transport: { ...transport, url: "https://other.example/mcp" } },
        }),
      ).toBe(false);
    }
  });
});

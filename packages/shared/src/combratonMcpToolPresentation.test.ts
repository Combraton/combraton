import { describe, expect, it } from "vite-plus/test";

import {
  COMBRATON_MCP_TOOL_NAMES,
  resolveCombratonMcpSummaryAction,
  resolveCombratonMcpToolPresentation,
} from "./combratonMcpToolPresentation.ts";

describe("resolveCombratonMcpToolPresentation", () => {
  it("recognizes every Combraton tool across provider prefixes and completion suffixes", () => {
    for (const tool of COMBRATON_MCP_TOOL_NAMES) {
      const presentation = resolveCombratonMcpToolPresentation(tool);
      expect(presentation, tool).not.toBeNull();
      for (const prefix of [
        "mcp__combraton__",
        "Combraton.",
        "combraton.",
        "combraton-direct.",
        "mcp__combraton_direct__",
        "combraton/",
        "combraton:",
        "mcp_combraton_",
        "Combraton ",
        "combraton · ",
      ]) {
        expect(resolveCombratonMcpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveCombratonMcpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });
});

it("takes a server with a common name for the person's own", () => {
  expect(resolveCombratonMcpToolPresentation("cmbr-0123456789abcdef_html_render")).not.toBeNull();
  expect(resolveCombratonMcpToolPresentation("own-notes_html_render")).toBeNull();
});

describe("resolveCombratonMcpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(
      resolveCombratonMcpSummaryAction("mcp__combraton__combraton_queue", { action: "list" }),
    ).toBe("queue-list");
    expect(resolveCombratonMcpSummaryAction("combraton_queue", { action: "edit" })).toBe(
      "queue-edit",
    );
    expect(
      resolveCombratonMcpSummaryAction("combraton_thread_transfer", { action: "status" }),
    ).toBe("thread-transfers");
    expect(resolveCombratonMcpSummaryAction("combraton_thread_configure", {})).toBe(
      "thread-configuration",
    );
    expect(resolveCombratonMcpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveCombratonMcpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});

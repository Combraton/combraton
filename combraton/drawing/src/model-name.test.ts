import { describe, expect, it } from "vite-plus/test";

import { modelName } from "./model-name.ts";

describe("the name of a model", () => {
  it.each([
    ["claude-opus-5-6", "Claude Opus 5.6"],
    ["claude-sonnet-5-6", "Claude Sonnet 5.6"],
    ["claude-opus-5", "Claude Opus 5"],
    ["claude-haiku-4-5-20251001", "Claude Haiku 4.5"],
    ["claude-opus-4-5@20251101", "Claude Opus 4.5"],
    ["claude-opus-4-6[1m]", "Claude Opus 4.6"],
    ["us.anthropic.claude-opus-4-6-v1", "Claude Opus 4.6"],
    ["anthropic/claude-opus-5-6", "Claude Opus 5.6"],
    ["gpt-6.3-astra", "GPT-6.3 Astra"],
    ["gpt-5.3-codex-spark", "GPT-5.3 Codex Spark"],
    ["gemini-4-neon", "Gemini 4 Neon"],
    ["gemini-3.8-flash-high", "Gemini 3.8 Flash (High)"],
    ["MiniMax-M4[1m]", "MiniMax M4"],
    ["MiniMax-M3.1-Flash[1m]", "MiniMax M3.1 Flash"],
    ["DeepSeek-Flash", "DeepSeek Flash"],
  ])("is made from %s when no list has it", (model, name) => {
    expect(modelName(model)).toBe(name);
  });

  it("is the one in the list of its agent", () => {
    expect(modelName("ep-2026-x7", [{ model: "ep-2026-x7", name: "DeepSeek Fast" }])).toBe(
      "DeepSeek Fast",
    );
  });

  it("is made from the id when the list has only the id", () => {
    const model = "claude-sonnet-5-6";
    expect(modelName(model, [{ model, name: model }])).toBe("Claude Sonnet 5.6");
    expect(modelName(model, [{ model, name: null }])).toBe("Claude Sonnet 5.6");
  });

  it("stays as the person wrote it for a model of their own without a name", () => {
    expect(modelName("ep-2026-x7")).toBe("ep-2026-x7");
    expect(modelName("opus")).toBe("opus");
  });
});

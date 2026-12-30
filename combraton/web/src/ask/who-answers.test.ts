// Who is shown as the one that answers has to be the one whom the server will ask.
import { describe, expect, it } from "vite-plus/test";

import type { ReadyAgent } from "../host.ts";
import { answerersOf, whoAnswers } from "./who-answers.tsx";

const ready = (agent: ReadyAgent["agent"], ...models: readonly string[]): ReadyAgent => ({
  agent,
  models: models.map((model) => ({ model, name: model })),
});
const agents = [ready("gemini"), ready("codex", "gpt-6-luna"), ready("claude", "claude-opus-5-6")];
const drew = (agent: "claude" | "gemini", model: string | null) => ({
  drawnBy: { agent, model, isDrawing: false, chatId: null, startedAt: "" },
});
const nobody = { drawnBy: null };

describe("who answers in a workflow's chat", () => {
  it("is never Gemini", () => {
    expect(answerersOf(agents)).toEqual(["codex", "claude"]);
    expect(whoAnswers(drew("gemini", null), agents, null, null)?.agent).toBe("codex");
    expect(whoAnswers(nobody, [ready("gemini")], null, null)).toBeNull();
  });

  it("is the one that drew, with its model only while that is offered", () => {
    expect(whoAnswers(drew("claude", "claude-opus-5-6"), agents, null, null)).toEqual({
      agent: "claude",
      model: "claude-opus-5-6",
      effort: null,
    });
    expect(whoAnswers(drew("claude", "claude-old"), agents, null, null)?.model).toBeNull();
  });

  it("is the agent of this chat after that, and before both whom the person chose", () => {
    const by = { agent: "claude", model: null, effort: "high" } as const;
    const chosen = { agent: "codex", model: "gpt-6-luna", effort: null } as const;
    expect(whoAnswers(nobody, agents, null, by)).toBe(by);
    expect(whoAnswers(nobody, agents, chosen, by)).toBe(chosen);
  });
});

import { describe, expect, it } from "@effect/vitest";

import { whyNotDraw } from "./why-not-draw.ts";

const claude = { kind: "agent", agent: "claude", model: null } as const;
const template = { kind: "template", templateId: "release-a-version", values: {} } as const;

describe("a goal is not sent", () => {
  it("when it is empty, unless a template is chosen", () => {
    expect(whyNotDraw({ goal: "", from: claude, onlyText: true })?.message).toBe(
      "There is no goal yet.",
    );
    expect(whyNotDraw({ goal: "", from: template, onlyText: true })).toBeNull();
    expect(whyNotDraw({ goal: "Fix it", from: claude, onlyText: true })).toBeNull();
  });

  it("when something is attached that the drawing would silently miss", () => {
    const problem = whyNotDraw({ goal: "Like this", from: claude, onlyText: false });
    expect(`${problem?.message} ${problem?.nextAction}`).toBe(
      "A workflow can only take text for now. Remove what you attached, or choose One agent.",
    );
  });

  it("when no agent is ready", () => {
    expect(whyNotDraw({ goal: "Fix it", from: null, onlyText: true })?.message).toBe(
      "No agent is ready to draw.",
    );
  });
});

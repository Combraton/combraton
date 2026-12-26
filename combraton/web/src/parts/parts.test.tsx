import { StepState, WorkState } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { Choice } from "./choice.tsx";
import { ProblemNote } from "./problem-note.tsx";
import { StateWord, stepLook, workLook } from "./state-word.tsx";

describe("the words of a state", () => {
  it("are green only for a step that a command has proved", () => {
    const steps = StepState.literals.map((state) =>
      stepLook({ state, proved: false, reused: false }),
    );
    const works = WorkState.literals.map((state) => workLook(state));
    expect([...steps, ...works].filter(({ tone }) => tone === "proved")).toEqual([]);
    expect(stepLook({ state: "done", proved: true, reused: false })).toEqual({
      word: "Passed",
      tone: "proved",
    });
    expect(stepLook({ state: "failed", proved: true, reused: false })).toEqual({
      word: "Failed",
      tone: "failed",
    });
  });

  it("stand beside their colour", () => {
    expect(renderToStaticMarkup(<StateWord word="Needs you" tone="needsYou" />)).toContain(
      "Needs you",
    );
  });
});

describe("Choice", () => {
  it("says which word is on, and why another cannot be chosen", () => {
    const html = renderToStaticMarkup(
      <Choice
        label="How to show this work"
        value="drawing"
        onChange={() => undefined}
        options={[
          { value: "chat", label: "Chat", whyNot: "No agent has a chat here yet." },
          { value: "drawing", label: "Drawing" },
        ]}
      />,
    );
    expect(html).toContain('aria-label="Chat. No agent has a chat here yet."');
    expect(html).toContain('disabled=""');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
});

describe("ProblemNote", () => {
  it("always says what to do next", () => {
    const html = renderToStaticMarkup(
      <ProblemNote problem={{ message: "Codex is signed out.", nextAction: "Sign in again." }} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Codex is signed out.");
    expect(html).toContain("Sign in again.");
  });
});

import { describe, expect, it } from "@effect/vitest";

import { answerNumber } from "../needs-you/answer-key.ts";
import { nextCard } from "./keys.ts";

describe("moving between cards with the keyboard", () => {
  const rows = [["read", "errors"], ["plan"], ["build"]];

  it("follows the rows up and down and a row left and right", () => {
    expect(nextCard(rows, "read", "ArrowRight")).toBe("errors");
    expect(nextCard(rows, "errors", "ArrowDown")).toBe("plan");
    expect(nextCard(rows, "plan", "ArrowUp")).toBe("read");
    expect(nextCard(rows, "plan", "End")).toBe("build");
    expect(nextCard(rows, "build", "Home")).toBe("read");
  });

  it("stays put at an edge and leaves other keys alone", () => {
    expect(nextCard(rows, "read", "ArrowUp")).toBeNull();
    expect(nextCard(rows, "read", "ArrowLeft")).toBeNull();
    expect(nextCard(rows, "read", "Tab")).toBeNull();
  });
});

describe("answering with a number key", () => {
  const plain = { metaKey: false, ctrlKey: false, altKey: false, repeat: false };

  it("takes 1 to 9 alone, and leaves shortcuts of the browser alone", () => {
    expect(answerNumber({ ...plain, key: "2" })).toBe("2");
    expect(answerNumber({ ...plain, key: "0" })).toBeNull();
    expect(answerNumber({ ...plain, key: "a" })).toBeNull();
    expect(answerNumber({ ...plain, key: "2", metaKey: true })).toBeNull();
  });

  it("takes a key that is held down only once", () => {
    expect(answerNumber({ ...plain, key: "1", repeat: true })).toBeNull();
  });
});

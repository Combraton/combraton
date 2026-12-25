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

  it("goes to the nearest card above and below, where the places are known", () => {
    const paths = [
      ["a", "b", "c", "d"],
      ["e", "f"],
    ];
    const middles: Readonly<Record<string, number>> = { a: 0, b: 1, c: 3, d: 4, e: 1, f: 4 };
    const to = (from: string, key: string) => nextCard(paths, from, key, (id) => middles[id] ?? 0);
    expect(["a", "b", "c", "d"].map((id) => to(id, "ArrowDown"))).toEqual(["e", "e", "f", "f"]);
    expect(to("e", "ArrowUp")).toBe("b");
    expect(to("f", "ArrowUp")).toBe("d");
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

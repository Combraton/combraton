import { describe, expect, it } from "vite-plus/test";

import type { LogRow } from "./logRows";
import { firstNewLine } from "./useNewLines";

const rowsOf = (...keys: readonly string[]) =>
  keys.map((key): LogRow => ({ kind: "day", key, at: "" }));
const asked = { held: "button", before: "a", below: "z", isBelowInSight: true };

describe("where the keyboard goes when lines have come", () => {
  it("is the new line right above the one that stays where it is", () => {
    expect(firstNewLine(rowsOf("a", "button", "x", "y", "z"), asked)).toBe("y");
    expect(firstNewLine(rowsOf("a", "x", "y", "z"), asked)).toBe("y");
  });

  it("is the line right after the button when the lines below it are out of sight", () => {
    const below = { ...asked, isBelowInSight: false };
    expect(firstNewLine(rowsOf("a", "button", "x", "y", "z"), below)).toBe("x");
    expect(firstNewLine(rowsOf("a", "x", "y", "z"), below)).toBe("x");
  });

  it("is nowhere while nothing new is there", () => {
    expect(firstNewLine(rowsOf("a", "button", "z"), asked)).toBeNull();
    expect(firstNewLine(rowsOf("a", "z"), asked)).toBeNull();
    expect(firstNewLine(rowsOf("a", "button"), { ...asked, below: null })).toBeNull();
  });
});

import { describe, expect, it } from "@effect/vitest";

import { foundWords } from "./lines-found.tsx";
import { roundWords } from "./round-divider.tsx";

const found = { show: "everything", query: "queue", count: 0, whole: true } as const;

describe("what is said above the lines of a chat", () => {
  it("is nothing while nothing is asked for", () => {
    expect(foundWords({ ...found, query: "", count: 12 })).toBeNull();
    expect(foundWords({ ...found, query: "", show: "problems", count: 2 })).toBeNull();
  });

  it("does not say that there is nothing while an output is still to be read", () => {
    expect(foundWords({ ...found, waiting: 2 })).toBe(
      'Looking for "queue". Still reading what 2 commands printed.',
    );
    expect(foundWords({ ...found, missed: 1 })).toBe(
      'Nothing found for "queue". What a command printed could not be read.',
    );
  });
});

describe("the line where a later round begins", () => {
  it("says who sent the work back, and never that a review did what the person did", () => {
    const why = "the expiry message still sends directly";
    expect(roundWords({ round: 2, by: "review", why })).toBe(
      "Round 2, sent back by the review: the expiry message still sends directly",
    );
    expect(roundWords({ round: 3, by: "you", why: "" })).toBe("Round 3, sent back by you");
  });
});

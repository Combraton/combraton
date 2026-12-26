import { describe, expect, it } from "@effect/vitest";

import { foundWords } from "./lines-found.tsx";
import { roundWords } from "./round-divider.tsx";

const found = { show: "everything", query: "queue", count: 0, whole: true } as const;

const allRead = {
  waiting: 0,
  missed: 0,
  running: false,
  edits: false,
  cut: false,
  outputs: 0,
};

describe("what is said above the lines of a chat", () => {
  it("is nothing while nothing is asked for", () => {
    expect(foundWords({ ...found, query: "", count: 12 })).toBeNull();
    expect(foundWords({ ...found, query: "", show: "problems", count: 2 })).toBeNull();
  });

  it("does not say that there is nothing while an output is still to be read", () => {
    expect(foundWords({ ...found, gaps: { ...allRead, waiting: 2 } })).toBe(
      "Looking for “queue”. Still reading 2 lines.",
    );
  });

  it("never says that there is nothing while lines are on their way, or could not be loaded", () => {
    const problems = { ...found, query: "", show: "problems" } as const;
    expect(foundWords({ ...found, whole: false, state: "loading" })).toBe("Looking for “queue”.");
    expect(foundWords({ ...problems, whole: false, state: "loading" })).toBe(
      "Looking for what went wrong.",
    );
    expect(foundWords({ ...found, whole: false, state: "failed" })).toBe(
      "Not all lines could be loaded. In the others “queue” does not stand.",
    );
    expect(foundWords({ ...problems, whole: false, state: "failed" })).toBe(
      "Not all lines could be loaded, so nobody knows yet whether something went wrong.",
    );
    expect(foundWords({ ...found, count: 2, whole: false, state: "loading" })).toBe(
      "2 lines with “queue” in the part that is loaded.",
    );
  });

  it("names the outputs of checks of which only the end is there", () => {
    expect(foundWords({ ...found, gaps: { ...allRead, outputs: 1 } })).toBe(
      "Nothing found for “queue”. Of 1 long output of a check only the end was searched.",
    );
    expect(foundWords({ ...found, gaps: { ...allRead, outputs: 2 } })).toBe(
      "Nothing found for “queue”. Of 2 long outputs of checks only the end was searched.",
    );
  });

  it("names what was not searched, and says nothing more when all of it was", () => {
    expect(foundWords({ ...found, gaps: allRead })).toBe("Nothing found for “queue”.");
    expect(foundWords({ ...found, gaps: { ...allRead, missed: 1, running: true } })).toBe(
      "Nothing found for “queue”. 1 line could not be read to the end. What still runs was not searched.",
    );
    expect(foundWords({ ...found, count: 2, gaps: { ...allRead, edits: true, cut: true } })).toBe(
      "2 lines with “queue”. The text of edits was not searched. Of a very long text only the beginning was searched.",
    );
  });
});

describe("the line where a later round begins", () => {
  it("says who sent the work back, and never that a review did what the person did", () => {
    const name = "Review the change";
    const why = "the expiry message still sends directly";
    expect(roundWords({ round: 2, reasons: [{ by: "review", name, why }] })).toBe(
      "Round 2, sent back by the review: the expiry message still sends directly",
    );
    expect(roundWords({ round: 3, reasons: [{ by: "you", name, why: "" }] })).toBe(
      "Round 3, sent back by you",
    );
  });
  it("names both reviews when two of them sent the same work back", () => {
    const reasons = [
      { by: "review", name: "Read the words", why: "Add the owl." },
      { by: "review", name: "Read the code", why: "Use one key." },
    ] as const;
    expect(roundWords({ round: 2, reasons })).toBe(
      "Round 2, sent back by “Read the words”: Add the owl. Also by “Read the code”: Use one key.",
    );
  });
});

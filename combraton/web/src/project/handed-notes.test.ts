import type { NoteFromWork } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { handedNotes } from "./handed-notes.ts";

const note = (workId: string, change: Partial<NoteFromWork> = {}): NoteFromWork => ({
  workId,
  memoryId: `${workId}-1`,
  kind: "finding",
  isPersons: false,
  text: "The SMS service sends failed reports late.",
  ...change,
});

describe("handedNotes", () => {
  it("says what earlier work gave, in the words of the note", () => {
    expect(handedNotes([note("a")], [{ id: "a", title: "Reports" }])).toEqual([
      {
        from: "a",
        title: "Reports",
        words: "Gave it a finding: “The SMS service sends failed reports late.”",
      },
    ]);
    const kinds = [
      [{ kind: "decision", text: "Use UTC" }, "Gave it a decision: “Use UTC”"],
      [{ kind: "rejected", text: "Use tabs" }, "Gave it a rejected idea: “Use tabs”"],
    ] as const;
    for (const [change, words] of kinds) {
      expect(handedNotes([note("a", change)], [{ id: "a", title: "" }])[0]?.words).toBe(words);
    }
  });

  it("says that the words are those of the person when the step got these", () => {
    const said = note("a", {
      kind: "decision",
      isPersons: true,
      text: "Use MySQL for\neverything.",
    });
    expect(handedNotes([said], [{ id: "a", title: "" }])[0]?.words).toBe(
      "Gave it your words: “Use MySQL for everything.”",
    );
  });

  it("names one finding of each work and counts the rest", () => {
    const notes = [
      note("a", { memoryId: "1", kind: "decision", text: "Use UTC" }),
      note("a", { memoryId: "2", text: "It is late" }),
      note("a", { memoryId: "3", text: "It is slow" }),
    ];
    expect(handedNotes(notes, [{ id: "a", title: "" }])[0]?.words).toBe(
      "Gave it a finding: “It is late”, and 2 more notes",
    );
  });

  it("tells only of work whose card is there, and of two at most", () => {
    const notes = ["a", "b", "c", "gone"].map((id) => note(id));
    const shown = ["c", "a", "b"].map((id) => ({ id, title: id }));
    expect(handedNotes(notes, shown).map(({ from }) => from)).toEqual(["c", "a"]);
    expect(handedNotes(notes, [])).toEqual([]);
  });
});

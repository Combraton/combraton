import { describe, expect, it } from "vite-plus/test";

import { command, fixture, reader, writer } from "../test/fixtures.ts";
import type { Step, Workflow } from "./workflow.ts";
import {
  fieldsInSentence,
  putWrittenWords,
  takeWrittenWords,
  wordsNotIn,
  wordsTwice,
  wordsWritten,
} from "./written-words.ts";

const drawing = (step: Step): Workflow => ({
  ...fixture("sonnet-bug"),
  blanks: [],
  loops: [],
  steps: [reader("code"), step, command("tests", "npm test", ["queue"])],
});
// A step that was just added: nothing in it is said yet.
const before = writer("queue", { name: "", brief: "", gives: "", after: ["code"] });
const words = { name: "Build the queue", brief: "Build it.", gives: "the queue" };
const after = { ...before, ...words };
const written = { before, after };
const namesOf = (fields: readonly { readonly field: string }[]) => fields.map(({ field }) => field);

describe("the words that an agent wrote into a step", () => {
  it("are known field by field, with what stood there before", () => {
    expect(wordsWritten(written)).toEqual([
      { field: "name", was: "", is: "Build the queue" },
      { field: "brief", was: "", is: "Build it." },
      { field: "gives", was: "", is: "the queue" },
    ]);
  });

  it("go in where the person wrote nothing, and what they typed stays", () => {
    const now = { ...before, gives: "my own words", effort: "high" };
    expect(namesOf(wordsTwice(now, written))).toEqual(["gives"]);
    const next = { ...now, name: words.name, brief: words.brief };
    expect(putWrittenWords(drawing(now), written)).toEqual(drawing(next));
    expect(namesOf(wordsNotIn(next, written))).toEqual(["gives"]);
    expect(takeWrittenWords(drawing(next), written)).toEqual(drawing({ ...after, effort: "high" }));
  });

  it("can be there twice in more than one field", () => {
    const now = { ...before, name: "Mine", brief: "My task." };
    expect(namesOf(wordsTwice(now, written))).toEqual(["name", "brief"]);
    expect(putWrittenWords(drawing(now), written)).toEqual(drawing({ ...now, gives: words.gives }));
  });

  it("are not there twice where both wrote the same", () => {
    expect(wordsTwice(after, written)).toEqual([]);
    expect(wordsNotIn(after, written)).toEqual([]);
    expect(putWrittenWords(drawing(before), written)).toEqual(drawing(after));
  });

  it("go back out where nobody changed them since", () => {
    const now = { ...after, brief: "Build it all." };
    const back = putWrittenWords(drawing(now), { before: after, after: before });
    expect(back).toEqual(drawing({ ...before, brief: "Build it all." }));
  });

  it("go nowhere when the step is gone, or is of another kind", () => {
    const other = command("queue", "npm test", ["code"]);
    for (const now of [drawing(other), { ...drawing(other), steps: [] }]) {
      expect(putWrittenWords(now, written)).toEqual(now);
      expect(takeWrittenWords(now, written)).toEqual(now);
    }
  });
});

it("a sentence names each field, and the step only once", () => {
  const all = wordsWritten(written);
  expect(fieldsInSentence(all, "“Build”")).toBe(
    "the name of “Build”, what it is told and what it hands on",
  );
  expect(fieldsInSentence(all.slice(1), "the step")).toBe(
    "what the step is told and what it hands on",
  );
  expect(fieldsInSentence(all.slice(1, 2), "“Build”")).toBe("what “Build” is told");
});
